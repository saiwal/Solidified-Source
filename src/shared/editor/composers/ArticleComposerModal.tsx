import type { ComponentProps } from "solid-js";
import ComposerModal from "../components/ComposerModal";
import ArticleComposer from "./ArticleComposer";

// Modal wrapper around ArticleComposer (mirrors ArticleModal in ArticlesView).

export default function ArticleComposerModal(props: {
  uid: number;
  nick: string;
  heading: string;
  scopeKey?: string;
  initial?: ComponentProps<typeof ArticleComposer>["initial"];
  translationOf?: { uuid: string; excludeLangs: string[] };
  coauthor?: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  return (
    <ComposerModal title={props.heading} onClose={props.onClose} widthClass="max-w-3xl" helpTarget="articles.writing_an_article">
      <ArticleComposer
        profileUid={props.uid}
        nick={props.nick}
        initial={props.initial}
        scopeKey={props.scopeKey}
        translationOf={props.translationOf}
        coauthor={props.coauthor}
        onSaved={props.onSaved}
        onCancel={props.onClose}
      />
    </ComposerModal>
  );
}
