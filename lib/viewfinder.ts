export interface Size {
  width: number;
  height: number;
}

export interface Square {
  left: number;
  top: number;
  size: number;
}

export function viewfinderSquare(_container: Size): Square {
  return { left: 0, top: 0, size: 0 };
}

export function videoSquare(_container: Size, _video: Size): Square {
  return { left: 0, top: 0, size: 0 };
}
