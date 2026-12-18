import type { DataMessagePartProps } from '@assistant-ui/react';
import { z } from 'zod';

// A component block's data may be incomplete while it streams, so each
// component reads only what it needs, and renders nothing until it can.
const NoticeDataSchema = z.looseObject({
  content: z.looseObject({ text: z.string() }),
});

const ComponentBlockSchema = z.looseObject({
  data: z.unknown(),
  fallbackContent: z.looseObject({ text: z.string() }).optional(),
});

type ComponentBlockProps = Pick<DataMessagePartProps, 'data'>;

function Notice({ label, block }: { label: string; block: unknown }) {
  const notice = NoticeDataSchema.safeParse(
    ComponentBlockSchema.safeParse(block).data?.data,
  );
  if (!notice.success) {
    return <></>;
  }
  return (
    <div className="component-notice">
      <p className="component-notice-label">{label}</p>
      <p>
        <strong>{notice.data.content.text}</strong>
      </p>
    </div>
  );
}

function GuardrailNotice({ data }: ComponentBlockProps) {
  return <Notice label="Guardrail triggered" block={data} />;
}

function OutOfScopeNotice({ data }: ComponentBlockProps) {
  return <Notice label="Out of scope" block={data} />;
}

// The spec asks clients to show a component's fallbackContent when they
// can't render it, or nothing without one.
function UnsupportedComponent({ data }: ComponentBlockProps) {
  const text = ComponentBlockSchema.safeParse(data).data?.fallbackContent?.text;
  return text ? <p className="message-text">{text}</p> : <></>;
}

// Each component block's part is named after its componentBlockType, as
// thread-message.ts makes them.
export const COMPONENT_BLOCKS = {
  by_name: {
    guardrailNotice: GuardrailNotice,
    outOfScopeNotice: OutOfScopeNotice,
  },
  Fallback: UnsupportedComponent,
};
