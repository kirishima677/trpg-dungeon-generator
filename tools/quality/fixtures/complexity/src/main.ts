export function simple() { return 1; }
export function flat(a: boolean,b: boolean) { if(a) return 1; if(b) return 2; return 3; }
export function nested(a: boolean,b: boolean) { if(a) { if(b) return 1; } return 3; }
export function boolean(a:boolean,b:boolean,c:boolean) { return a && b || c; }
