import { buildApp, buildIsStale } from '../node/build.ts';

/** The tests serve the built app, as kb serve does. */
export default async function build(): Promise<void> {
  if (await buildIsStale()) await buildApp();
}
