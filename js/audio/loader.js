const FOLDER = new URL('../../sounds/', import.meta.url);

export function createLoader(clips, folder = FOLDER) {
  const downloads = new Map();
  const ready = new Map();

  async function download(name) {
    const response = await fetch(new URL(clips[name].file, folder));
    if (!response.ok) throw new Error(clips[name].file);
    return response.arrayBuffer();
  }

  for (const name of Object.keys(clips)) {
    downloads.set(name, download(name).catch(() => null));
  }

  return {
    get: (name) => ready.get(name),
    async decode(context) {
      await Promise.all([...downloads].map(async ([name, pending]) => {
        const data = await pending;
        downloads.delete(name);
        if (!data) return;
        try {
          ready.set(name, await context.decodeAudioData(data));
        } catch {
          ready.delete(name);
        }
      }));
    }
  };
}

export function createLoop(context, buffer, [from, to], output) {
  const volume = context.createGain();
  volume.gain.value = 0;
  volume.connect(output);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.loopStart = from;
  source.loopEnd = to;
  source.connect(volume);
  source.start(0, from);
  return {
    level(value, glide) {
      volume.gain.setTargetAtTime(value, context.currentTime, glide);
    },
    rate(value, glide) {
      source.playbackRate.setTargetAtTime(value, context.currentTime, glide);
    }
  };
}
