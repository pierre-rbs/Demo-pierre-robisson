/**
 * Forneria — l'image d'article, sa légende, et le bouton qui la refait.
 *
 * POURQUOI UNE EXTENSION : une image sans légende ni source, dans un article
 * qui avance des chiffres, perd la moitié de sa valeur — et la légende est
 * du texte que Google lit, contrairement à ce qui est dessiné dans l'image.
 * TipTap ne connaît que <img> ; sans ce nœud, un <figure><figcaption> écrit
 * par le serveur MCP serait aplati à la première réouverture de l'article, en
 * silence, exactement comme un tableau ou un <svg>.
 *
 * La légende est portée par un ATTRIBUT plutôt que par du contenu éditable :
 * un nœud à contenu mixte (image + légende) demande une NodeView React et
 * beaucoup de cas limites, là où l'attribut suffit à la préserver et à
 * l'éditer par un bouton. Rendu : <figure><img><figcaption> quand il y a une
 * légende, <img> nu sinon — pas de <figure> vide dans le HTML public.
 *
 * POURQUOI UNE NODEVIEW, MAINTENANT : la pastille de génération se pose SUR
 * l'image, au survol. Elle ne change rien au HTML — `renderHTML` et
 * `parseHTML` restent seuls à décider de ce qui entre et de ce qui sort, et le
 * test d'aller-retour continue de les mesurer. La NodeView ne gouverne que ce
 * qu'on voit pendant l'édition.
 */
import * as React from "react";
import Image from "@tiptap/extension-image";
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import { BlogImageAi } from "./BlogImageAi";

declare module "@tiptap/extension-image" {
  interface ImageOptions {
    /** Le titre de l'article, lu à la demande : il change pendant qu'on écrit. */
    getArticleTitle?: () => string;
  }
}

/**
 * Ce qu'on voit à l'édition : l'image, sa légende, et la pastille au survol.
 * `contentEditable={false}` sur toute la figure — l'image est un nœud atomique,
 * et un clic dans la pastille ne doit pas être compris comme un clic de texte.
 */
function CaptionedImageView(props: NodeViewProps) {
  const [hover, setHover] = React.useState(false);
  const src = (props.node.attrs.src as string | null) ?? "";
  const caption = (props.node.attrs.caption as string | null) ?? "";

  return (
    <NodeViewWrapper
      as="figure"
      data-forneria-chart={(props.node.attrs.chart as string | null) ?? undefined}
      style={{ position: "relative" }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={(props.node.attrs.alt as string | null) ?? ""}
        title={(props.node.attrs.title as string | null) ?? undefined}
        data-drag-handle
        style={{ outline: props.selected ? "2px solid var(--tomato-500)" : "none", outlineOffset: 2 }}
      />
      {caption && <figcaption>{caption}</figcaption>}
      <BlogImageAi
        src={src}
        caption={caption}
        alt={(props.node.attrs.alt as string | null) ?? ""}
        visible={hover || props.selected}
        articleTitle={props.extension.options.getArticleTitle?.() ?? ""}
        textBefore={() => {
          const pos = typeof props.getPos === "function" ? props.getPos() : null;
          if (pos === null || pos === undefined) return "";
          return props.editor.state.doc.textBetween(0, pos, " ", " ");
        }}
        onGenerated={(url) => props.updateAttributes({ src: url })}
      />
    </NodeViewWrapper>
  );
}

export const CaptionedImage = Image.extend({
  // Pas de addOptions : `getArticleTitle` est déclarée sur ImageOptions
  // ci-dessus et arrive par configure(), sans défaut à poser.
  addNodeView() {
    return ReactNodeViewRenderer(CaptionedImageView);
  },

  addAttributes() {
    return {
      ...this.parent?.(),
      caption: {
        default: null,
        // La légende vit dans <figcaption>, pas dans un attribut HTML : elle
        // doit rester lisible par Google et par un lecteur d'écran.
        renderHTML: () => ({}),
      },
      // Les données d'un graphique (blog_graphique), portées par le <figure>.
      // Sans cet attribut ici, TipTap les effacerait à la première réouverture
      // de l'article et le graphique redeviendrait une image fixe, en silence.
      // renderHTML vide : elles vont sur la figure, pas sur l'image — c'est
      // renderHTML du nœud qui les y repose.
      chart: {
        default: null,
        renderHTML: () => ({}),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: "figure",
        getAttrs: (node) => {
          const el = node as HTMLElement;
          const img = el.querySelector("img");
          if (!img) return false;
          return {
            src: img.getAttribute("src"),
            alt: img.getAttribute("alt"),
            title: img.getAttribute("title"),
            caption: el.querySelector("figcaption")?.textContent?.trim() || null,
            chart: el.getAttribute("data-forneria-chart"),
          };
        },
      },
      // Le repli de l'extension d'origine : une image nue reste une image.
      { tag: 'img[src]:not([src^="data:"])' },
    ];
  },

  renderHTML({ HTMLAttributes, node }) {
    const caption = node.attrs.caption as string | null;
    const chart = node.attrs.chart as string | null;
    const { caption: _drop, chart: _dropChart, ...attrs } = HTMLAttributes as Record<string, unknown>;
    void _drop;
    void _dropChart;
    if (!caption && !chart) return ["img", attrs];
    const figure = chart ? { "data-forneria-chart": chart } : {};
    if (!caption) return ["figure", figure, ["img", attrs]];
    return ["figure", figure, ["img", attrs], ["figcaption", {}, caption]];
  },
});
