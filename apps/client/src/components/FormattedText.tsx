import { Fragment, memo, useMemo } from 'react';
import { parseMarkdown, type Block, type Inline, type ListBlock } from '../lib/markdown';
import { TextRefView } from './TextRef';

/** Überschriften im Text liegen unter den Titeln der Reiter und Dialoge (h2). */
const HEADING_TAG = { 1: 'h3', 2: 'h4', 3: 'h5' } as const;

function Inlines({ nodes }: { nodes: Inline[] }) {
  return nodes.map((n, i) => {
    if (n.type === 'text') return <Fragment key={i}>{n.text}</Fragment>;
    if (n.type === 'ref') return <TextRefView key={i} textRef={n.ref} />;
    const Tag = n.type;
    return (
      <Tag key={i}>
        <Inlines nodes={n.children} />
      </Tag>
    );
  });
}

function List({ list }: { list: ListBlock }) {
  const items = list.items.map((item, i) => (
    <li key={i}>
      <Inlines nodes={item.children} />
      {item.sub.map((sub, k) => (
        <List key={k} list={sub} />
      ))}
    </li>
  ));
  return list.ordered ? <ol start={list.start}>{items}</ol> : <ul>{items}</ul>;
}

function BlockView({ block }: { block: Block }) {
  switch (block.type) {
    case 'heading': {
      const Tag = HEADING_TAG[block.level];
      return (
        <Tag>
          <Inlines nodes={block.children} />
        </Tag>
      );
    }
    case 'paragraph':
      return (
        <p>
          <Inlines nodes={block.children} />
        </p>
      );
    case 'list':
      return <List list={block} />;
    case 'table':
      return (
        <div className="md-table">
          <table>
            <thead>
              <tr>
                {block.head.map((cell, i) => (
                  <th key={i} scope="col">
                    <Inlines nodes={cell} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, i) => (
                <tr key={i}>
                  {row.map((cell, k) => (
                    <td key={k}>
                      <Inlines nodes={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case 'readAloud':
      return (
        <blockquote className="read-aloud">
          <Blocks blocks={block.children} />
        </blockquote>
      );
    case 'rule':
      return <hr />;
  }
}

function Blocks({ blocks }: { blocks: Block[] }) {
  return blocks.map((b, i) => <BlockView key={i} block={b} />);
}

/** Text mit Überschriften, Listen, Tabellen und Vorlesekästen; nie als HTML eingesetzt. */
export const FormattedText = memo(function FormattedText({ text }: { text: string }) {
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  return (
    <div className="md">
      <Blocks blocks={blocks} />
    </div>
  );
});
