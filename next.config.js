/** @type {import('next').NextConfig} */
const nextConfig = {
  // NB : pas de `output: 'standalone'` — incompatible avec `next start` (le script
  // `npm run start`) et inutile sur Vercel, qui gère son propre packaging.
  reactStrictMode: true,

  experimental: {
    // Vidéos jusqu'à 500 MB via server actions.
    serverActions: {
      bodySizeLimit: '500mb',
    },
    // Pas de cache routeur pour les pages dynamiques : après une validation, la
    // vue d'ensemble doit refléter l'étape réelle, pas un rendu vieux de 30 s.
    staleTimes: {
      dynamic: 0,
    },
    // pdfkit (moteur de @react-pdf) charge ses polices standard par un require
    // dynamique que le traçage de Vercel ne voit pas : sans ça, la route PDF
    // plante en prod (« Cannot load the standard font Helvetica »).
    outputFileTracingIncludes: {
      '/api/billing/**': ['./node_modules/pdfkit/js/standard-fonts/**/*'],
      // Le PDF joint aux mails est rendu dans l'action serveur de /billing/[id].
      '/billing/**': ['./node_modules/pdfkit/js/standard-fonts/**/*'],
    },
    // Tree-shake les imports « barrel » pour alléger les bundles client.
    optimizePackageImports: [
      'lucide-react',
      'recharts',
      '@dnd-kit/core',
      'date-fns',
    ],
  },
}

module.exports = nextConfig
