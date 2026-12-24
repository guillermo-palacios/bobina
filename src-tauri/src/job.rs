//! Grupo de procesos que se terminan juntos (un Job Object en Windows).
//!
//! `yt-dlp.exe` (PyInstaller) arranca un segundo proceso con el intérprete de Python y este, a su
//! vez, `ffmpeg` y `deno`: matar solo el primero dejaría los demás trabajando. Además, gracias a
//! `KILL_ON_JOB_CLOSE`, si la app se cierra (o se cuelga) a mitad de una descarga, Windows termina
//! todos esos procesos.

pub use imp::Job;

#[cfg(windows)]
mod imp {
    use std::os::windows::io::AsRawHandle;
    use std::process::Child;
    use std::{io, mem, ptr};

    use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
    use windows_sys::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
        SetInformationJobObject, TerminateJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
        JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };

    #[derive(Debug)]
    pub struct Job(HANDLE);

    // SAFETY: un handle de Job Object es un objeto del kernel que se puede usar desde cualquier hilo.
    unsafe impl Send for Job {}
    unsafe impl Sync for Job {}

    impl Job {
        pub fn new() -> io::Result<Self> {
            // SAFETY: sin atributos de seguridad ni nombre; el handle se comprueba justo después.
            let handle = unsafe { CreateJobObjectW(ptr::null(), ptr::null()) };
            if handle.is_null() {
                return Err(io::Error::last_os_error());
            }
            let job = Job(handle);

            // SAFETY: estructura de datos plana para la que todo ceros es un valor válido.
            let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = unsafe { mem::zeroed() };
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            // SAFETY: `info` vive durante la llamada y se pasa con su tamaño exacto.
            let ok = unsafe {
                SetInformationJobObject(
                    job.0,
                    JobObjectExtendedLimitInformation,
                    ptr::from_ref(&info).cast(),
                    mem::size_of_val(&info) as u32,
                )
            };
            if ok == 0 {
                return Err(io::Error::last_os_error());
            }
            Ok(job)
        }

        /// Mete `child` en el grupo; los procesos que lance a partir de ahora también entran.
        pub fn assign(&self, child: &Child) -> io::Result<()> {
            // SAFETY: ambos handles son válidos mientras existan `self` y `child`.
            let ok = unsafe { AssignProcessToJobObject(self.0, child.as_raw_handle() as HANDLE) };
            if ok == 0 {
                return Err(io::Error::last_os_error());
            }
            Ok(())
        }

        /// Termina todos los procesos del grupo. Sin efecto si ya no queda ninguno.
        pub fn terminate(&self) {
            // SAFETY: el handle es válido hasta `drop`.
            unsafe { TerminateJobObject(self.0, 1) };
        }
    }

    impl Drop for Job {
        fn drop(&mut self) {
            // Al cerrar el último handle, Windows termina lo que quede vivo (KILL_ON_JOB_CLOSE).
            // SAFETY: el handle es propio y no se vuelve a usar.
            unsafe { CloseHandle(self.0) };
        }
    }
}

/// Fuera de Windows (no es un objetivo de la app) solo se termina el proceso principal.
#[cfg(not(windows))]
mod imp {
    use std::io;
    use std::process::{Child, Command};
    use std::sync::{Mutex, PoisonError};

    #[derive(Debug)]
    pub struct Job(Mutex<Option<u32>>);

    impl Job {
        pub fn new() -> io::Result<Self> {
            Ok(Job(Mutex::new(None)))
        }

        pub fn assign(&self, child: &Child) -> io::Result<()> {
            *self.0.lock().unwrap_or_else(PoisonError::into_inner) = Some(child.id());
            Ok(())
        }

        pub fn terminate(&self) {
            if let Some(pid) = *self.0.lock().unwrap_or_else(PoisonError::into_inner) {
                let _ = Command::new("kill").arg("-9").arg(pid.to_string()).status();
            }
        }
    }
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;
    use crate::process;
    use std::io::Read;
    use std::path::Path;
    use std::process::Stdio;
    use std::time::{Duration, Instant};

    #[test]
    fn terminate_kills_the_whole_process_tree() {
        // `cmd` lanza `ping`, un nieto que hereda la tubería de salida: esta solo se cierra (EOF)
        // cuando mueren los dos. Sin el Job, `ping` la mantendría abierta 30 segundos.
        let job = Job::new().unwrap();
        let mut child = process::command(Path::new("cmd"))
            .args(["/C", "ping -n 30 127.0.0.1"])
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        job.assign(&child).unwrap();
        std::thread::sleep(Duration::from_millis(500));

        let started = Instant::now();
        job.terminate();
        let mut output = Vec::new();
        child
            .stdout
            .take()
            .unwrap()
            .read_to_end(&mut output)
            .unwrap();
        child.wait().unwrap();
        assert!(
            started.elapsed() < Duration::from_secs(5),
            "el nieto siguió vivo"
        );
    }
}
