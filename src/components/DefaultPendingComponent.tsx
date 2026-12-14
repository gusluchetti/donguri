import { PageScroll } from "~/components/PageScroll";
import { Spinner } from "./Spinner";

export function DefaultPendingComponent() {
  return (
    <PageScroll>
      <div
        className="max-w-[1100px] mx-auto px-4 sm:px-6 pt-8 flex items-center justify-center"
        style={{ minHeight: 120 }}
      >
        <Spinner />
      </div>
    </PageScroll>
  );
}
