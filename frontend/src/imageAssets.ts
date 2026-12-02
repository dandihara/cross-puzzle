const decoded = new Map<string, Promise<void>>();

export function prepareImages(urls: Iterable<string>) {
  return Promise.all([...new Set(urls)].map(src => {
    let pending = decoded.get(src);
    if (!pending) {
      const image = new Image();
      image.src = src;
      pending = image.decode().catch(error => { decoded.delete(src); throw error; });
      decoded.set(src, pending);
    }
    return pending;
  }));
}

export function avatarImages(root: Element | null) {
  return [...(root?.querySelectorAll('image') ?? [])].map(el => el.getAttribute('href')).filter((url): url is string => !!url);
}
