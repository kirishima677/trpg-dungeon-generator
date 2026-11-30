export function partial(value: boolean) {
  if (value) {
    return 1;
  }
  return 0;
}
export function never() {
  return 2;
}
export function full() {
  return 3;
}
