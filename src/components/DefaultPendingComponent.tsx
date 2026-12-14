import { Spinner } from "./Spinner";

export function DefaultPendingComponent() {
  return (
    <div className="flex-1 overflow-y-auto">
      <div
        className="max-w-[1100px] mx-auto px-4 sm:px-6 pt-8 flex items-center justify-center"
        style={{ minHeight: 120 }}
      >
        <Spinner />
      </div>
    </div>
  );
}
