export class NetError extends Error {
  constructor(kind) {
    super(kind);
    this.name = 'NetError';
    this.kind = kind;
  }
}
