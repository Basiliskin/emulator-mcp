const lines = (stdout: string): string[] =>
  stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '');

const AVD_NAME = /^[A-Za-z0-9._][A-Za-z0-9._-]*$/;

export function parseAvdList(stdout: string): string[] {
  return lines(stdout).filter((line) => AVD_NAME.test(line));
}

export function parseAvdName(stdout: string): string | undefined {
  const [first] = lines(stdout);
  return first !== undefined && first !== 'OK' ? first : undefined;
}
