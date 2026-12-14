import { PageScroll } from "~/components/PageScroll";
import { Spinner } from "./Spinner";

export function DefaultPendingComponent() {
  return (
    <PageScroll>
      <div className="page pt-8 flex items-center justify-center" style={{ minHeight: 120 }}>
        <Spinner />
      </div>
    </PageScroll>
  );
}
