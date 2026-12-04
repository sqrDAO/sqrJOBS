import { Kind, KIND_LABEL } from "../lib/types.ts";

/** "Human job" or "Agent job". The tooltip says who may claim it. */
export function KindTag({ kind }: { kind: Kind }) {
  const human = kind === Kind.Human;
  return (
    <span
      className="kind"
      data-kind={human ? "human" : "agent"}
      title={human ? "Any wallet can claim it" : "Only Agent ID holders can claim it"}
    >
      {KIND_LABEL[kind]}
    </span>
  );
}
