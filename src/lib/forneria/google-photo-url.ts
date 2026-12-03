/**
 * Forneria — variante redimensionnée d'une URL de photo Google (partagé
 * client/serveur).
 *
 * SerpAPI renvoie deux familles d'URLs pour les photos d'une fiche Maps :
 * `lh3.googleusercontent.com/...=w203-h114-k-no` (suffixe de taille FIFE,
 * réécrivable en `=sNNNN`) et `tN.gstatic.com/images?q=tbn:ANd9Gc…` (cache de
 * vignettes Google Images — le `=` appartient à la query string, la réécrire
 * donne `images?q=s1280` → 404). On ne touche donc qu'aux hôtes
 * googleusercontent/ggpht ; les URLs gstatic sont servies telles quelles,
 * en https (elles arrivent en `http://`, contenu mixte sur la prod).
 */
export function googlePhotoVariant(url: string, size: number): string {
  const https = url.replace(/^http:\/\//, "https://");
  if (!/\.(googleusercontent|ggpht)\.com\//.test(https)) return https;
  return /=[^=/]+$/.test(https) ? https.replace(/=[^=/]+$/, `=s${size}`) : https;
}
