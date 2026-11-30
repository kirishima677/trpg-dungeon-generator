declare const location: Location;
declare const el: HTMLElement;
declare const DOMPurify: { sanitize(value: string): string };
el.innerHTML = location.hash;
el.innerHTML = DOMPurify.sanitize(location.hash);
el.href = "javascript:alert(1)";
eval(location.search);
