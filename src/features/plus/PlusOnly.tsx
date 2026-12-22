import { LinkButton } from "~/components/LinkButton";
import { PageScroll } from "~/components/PageScroll";

/** In place of a page that comes with Plus, for someone without it. */
export function PlusOnly({ title }: { title: string }) {
  return (
    <PageScroll>
      <div className="page py-4 sm:py-6">
        <h1 className="page-title">{title}</h1>
        <p className="m-0 mt-1 mb-3 text-ink-2">Comes with donguri Plus.</p>
        <LinkButton to="/plus" variant="primary">
          See plans
        </LinkButton>
      </div>
    </PageScroll>
  );
}
