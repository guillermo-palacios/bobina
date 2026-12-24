//! Ejecución de yt-dlp y ffmpeg: lectura en vivo de su salida, cancelación y límite de tiempo.

use std::collections::VecDeque;
use std::ffi::OsString;
use std::io::{BufReader, Read};
use std::path::Path;
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use super::errors::Failure;
use crate::job::Job;
use crate::process;

/// Líneas finales de stderr que se guardan para explicar un fallo.
const STDERR_TAIL: usize = 20;

/// Permite cancelar desde otro hilo el proceso en marcha, con todos sus subprocesos.
#[derive(Debug, Default)]
pub struct Control {
    cancelled: AtomicBool,
    running: Mutex<Option<Arc<Job>>>,
}

impl Control {
    pub fn cancel(&self) {
        self.cancelled.store(true, Ordering::Release);
        if let Some(job) = self
            .running
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .as_ref()
        {
            job.terminate();
        }
    }

    pub fn is_cancelled(&self) -> bool {
        self.cancelled.load(Ordering::Acquire)
    }

    /// Espera `pause`, salvo que se cancele antes.
    pub fn wait(&self, pause: Duration) -> Result<(), Failure> {
        let deadline = Instant::now() + pause;
        while !self.is_cancelled() && Instant::now() < deadline {
            thread::sleep(Duration::from_millis(50));
        }
        self.check()
    }

    pub fn check(&self) -> Result<(), Failure> {
        if self.is_cancelled() {
            Err(Failure::Cancelled)
        } else {
            Ok(())
        }
    }

    fn set_running(&self, job: Option<Arc<Job>>) {
        *self.running.lock().unwrap_or_else(PoisonError::into_inner) = job;
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Source {
    Stdout,
    Stderr,
}

/// Ejecuta `exe` dentro de un [`Job`] (para poder cancelarlo con todos sus subprocesos) y pasa cada
/// línea a `on_line` en cuanto llega. Con `timeout`, lo termina si se pasa de tiempo.
pub fn run(
    exe: &Path,
    args: &[OsString],
    control: &Control,
    timeout: Option<Duration>,
    mut on_line: impl FnMut(Source, &str),
) -> Result<(), Failure> {
    control.check()?;
    let job = Arc::new(Job::new().map_err(Failure::Launch)?);
    control.set_running(Some(job.clone()));
    let result = run_in_job(exe, args, control, &job, timeout, &mut on_line);
    control.set_running(None);
    result
}

fn run_in_job(
    exe: &Path,
    args: &[OsString],
    control: &Control,
    job: &Job,
    timeout: Option<Duration>,
    on_line: &mut dyn FnMut(Source, &str),
) -> Result<(), Failure> {
    let mut child = process::command(exe)
        .args(args)
        // Títulos con acentos, emojis... sin depender de la página de códigos de la consola.
        .env("PYTHONIOENCODING", "utf-8")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(Failure::Launch)?;
    if let Err(err) = job.assign(&child) {
        log::warn!("No se pudo agrupar {} en un Job: {err}", exe.display());
    }
    // Una cancelación que llegó mientras se lanzaba el proceso.
    if control.is_cancelled() {
        job.terminate();
    }

    let (sender, lines) = mpsc::channel();
    if let Some(pipe) = child.stdout.take() {
        read_lines(pipe, Source::Stdout, sender.clone());
    }
    if let Some(pipe) = child.stderr.take() {
        read_lines(pipe, Source::Stderr, sender.clone());
    }
    drop(sender);

    let deadline = timeout.map(|timeout| Instant::now() + timeout);
    let mut timed_out = false;
    let mut errors = ErrorTail::default();
    loop {
        let received = match deadline.filter(|_| !timed_out) {
            Some(deadline) => {
                lines.recv_timeout(deadline.saturating_duration_since(Instant::now()))
            }
            None => lines.recv().map_err(|_| RecvTimeoutError::Disconnected),
        };
        match received {
            Ok((source, line)) => {
                if source == Source::Stderr {
                    errors.push(&line);
                }
                on_line(source, &line);
            }
            Err(RecvTimeoutError::Timeout) => {
                log::warn!("{} superó el tiempo límite y se detiene", exe.display());
                timed_out = true;
                job.terminate();
            }
            Err(RecvTimeoutError::Disconnected) => break,
        }
    }
    let status = child.wait().map_err(Failure::Launch)?;

    control.check()?;
    if timed_out {
        return Err(Failure::exit(status.code(), "timed out"));
    }
    if !status.success() {
        return Err(Failure::exit(status.code(), errors.into_detail()));
    }
    Ok(())
}

/// Lee `pipe` línea a línea. ffmpeg reescribe su progreso con `\r`, así que también separa líneas.
fn read_lines(pipe: impl Read + Send + 'static, source: Source, sender: Sender<(Source, String)>) {
    thread::spawn(move || {
        let mut line = Vec::new();
        let flush = |line: &mut Vec<u8>| {
            let text = String::from_utf8_lossy(line).trim_end().to_owned();
            line.clear();
            text.is_empty() || sender.send((source, text)).is_ok()
        };
        for byte in BufReader::new(pipe).bytes() {
            match byte {
                Ok(b'\n' | b'\r') => {
                    if !flush(&mut line) {
                        return;
                    }
                }
                Ok(byte) => line.push(byte),
                Err(_) => break,
            }
        }
        flush(&mut line);
    });
}

/// Los errores finales de stderr, o las últimas líneas si ninguna está marcada como error.
#[derive(Default)]
struct ErrorTail(VecDeque<String>);

impl ErrorTail {
    fn push(&mut self, line: &str) {
        if self.0.len() == STDERR_TAIL {
            self.0.pop_front();
        }
        self.0.push_back(line.to_owned());
    }

    fn into_detail(self) -> String {
        let errors: Vec<_> = self
            .0
            .iter()
            .filter(|line| line.starts_with("ERROR:"))
            .cloned()
            .collect();
        if errors.is_empty() {
            Vec::from(self.0)
        } else {
            errors
        }
        .join("\n")
    }
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    fn cmd(script: &str) -> Vec<OsString> {
        vec!["/C".into(), script.into()]
    }

    #[test]
    fn splits_lines_and_keeps_the_errors() {
        let mut seen = Vec::new();
        let result = run(
            Path::new("cmd"),
            &cmd("echo hola& echo ERROR: roto 1>&2& echo aviso 1>&2& exit 3"),
            &Control::default(),
            None,
            |source, line| seen.push((source, line.to_owned())),
        );
        assert!(seen.contains(&(Source::Stdout, "hola".into())), "{seen:?}");
        assert!(seen.contains(&(Source::Stderr, "aviso".into())), "{seen:?}");
        match result {
            Err(Failure::Exit { code, detail }) => {
                assert_eq!(code, Some(3));
                assert_eq!(detail, "ERROR: roto");
            }
            other => panic!("{other:?}"),
        }
    }

    #[test]
    fn stops_at_the_time_limit() {
        let started = Instant::now();
        let result = run(
            Path::new("cmd"),
            &cmd("ping -n 30 127.0.0.1"),
            &Control::default(),
            Some(Duration::from_millis(400)),
            |_, _| {},
        );
        assert!(matches!(result, Err(Failure::Exit { .. })), "{result:?}");
        assert!(started.elapsed() < Duration::from_secs(5));
    }

    #[test]
    fn a_cancelled_control_never_starts() {
        let control = Control::default();
        control.cancel();
        let result = run(
            Path::new("no-existe"),
            &[],
            &control,
            None,
            |_, _| unreachable!(),
        );
        assert!(matches!(result, Err(Failure::Cancelled)));
    }
}
