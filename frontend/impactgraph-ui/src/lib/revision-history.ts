// A retried page or overlapping Git history must not duplicate options.
export function appendHistory<T extends {hash:string}>(prior:T[], page:T[]):T[] {
  return [...new Map([...prior,...page].map(commit=>[commit.hash,commit])).values()];
}
