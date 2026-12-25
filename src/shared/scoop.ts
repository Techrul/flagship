// Scoop (Windows) keeps stable and beta as two packages: "flagship" from this repo's bucket, and "flagship-beta" from
// a file that CI replaces with every beta (the scoop-beta branch). Scoop does the installing, so Flagship can only
// say which command to run.

export const SCOOP_BUCKET = 'https://github.com/Techrul/flagship';
export const SCOOP_BETA = 'https://raw.githubusercontent.com/Techrul/flagship/scoop-beta/flagship-beta.json';
export type ScoopPackage = 'flagship' | 'flagship-beta';

const REMOVE = 'Close Flagship, then run this in PowerShell. Your games and settings stay.';

/** Going from one package to the other. */
export function scoopSwitch(to: ScoopPackage): string {
  return to === 'flagship-beta'
    ? `scoop uninstall flagship; scoop install ${SCOOP_BETA}`
    : `scoop uninstall flagship-beta; scoop bucket add flagship ${SCOOP_BUCKET}; scoop install flagship/flagship`;
}

/** What to run to follow the chosen update channel. `switching`: this package can't follow it. */
export function scoopUpdate(installed: ScoopPackage, beta: boolean): { hint: string; command: string; switching: boolean } {
  const wanted: ScoopPackage = beta ? 'flagship-beta' : 'flagship';
  if (wanted !== installed) {
    return { hint: `With Scoop, ${beta ? 'betas are' : 'stable is'} a separate package. ${REMOVE}`, command: scoopSwitch(wanted), switching: true };
  }
  return { hint: 'Close Flagship, then run this in PowerShell.', command: `scoop update; scoop update ${installed}`, switching: false };
}
