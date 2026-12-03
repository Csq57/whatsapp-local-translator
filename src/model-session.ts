// Chrome can install a component while its original create() request is still pending.
// Once Chrome reports it available, open an installed session in the same page.
export async function openModel<T extends { destroy?(): void }>(
  create: () => Promise<T>,
  availability: () => Promise<string>
): Promise<T> {
  let finished = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const pending = new Promise<T>((resolve, reject) => {
    function accept(session: T) {
      if (finished) {
        session.destroy?.();
        return;
      }
      finished = true;
      resolve(session);
    }
    async function checkInstalled() {
      if (finished) return;
      try {
        if ((await availability()) === "available" && !finished) {
          const session = await create();
          accept(session);
          return;
        }
      } catch {
        // The primary request still owns the download and its error reporting.
      }
      if (!finished) timer = setTimeout(checkInstalled, 3000);
    }
    void create().then(accept, reject);
    timer = setTimeout(checkInstalled, 3000);
  });
  try {
    return await pending;
  } finally {
    finished = true;
    clearTimeout(timer);
  }
}
