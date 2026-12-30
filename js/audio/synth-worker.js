import { finish, SOUND_NAMES, synthesizeInSteps } from './recipes.js';

self.onmessage = ({ data: rate }) => {
  for (const name of SOUND_NAMES) {
    const samples = finish(synthesizeInSteps(name, rate));
    self.postMessage({ name, samples }, [samples.buffer]);
  }
  self.close();
};
