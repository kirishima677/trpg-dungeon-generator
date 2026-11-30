export function layerOf(path) {
  for (const [prefix, layer] of [
    ['src/model/generation/', 'Domain.Generation'],
    ['src/model/random/', 'Domain.Random'],
    ['src/model/', 'Domain'],
    ['src/application/', 'Application'],
    ['src/repository/', 'Persistence'],
    ['src/db/', 'Persistence'],
    ['src/generation/worker/', 'Worker'],
    ['src/generation/workspace/', 'State'],
    ['src/store/', 'State'],
    ['src/components/', 'Presentation'],
    ['src/editor/', 'Editor.Support'],
    ['src/publishing/', 'Publication'],
  ])
    if (path.startsWith(prefix)) return layer;
  return path.startsWith('src/') ? 'Support' : 'External';
}
