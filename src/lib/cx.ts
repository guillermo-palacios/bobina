/** Une clases CSS ignorando las vacías: `cx("base", activo && "resaltado")`. */
export const cx = (...classes: Array<string | false | null | undefined>) =>
  classes.filter(Boolean).join(" ");
