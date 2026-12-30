let timer = 0;

self.onmessage = ({ data }) => {
  clearInterval(timer);
  if (data === 'start') timer = setInterval(() => self.postMessage(0), 1000 / 30);
};
