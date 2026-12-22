import { queryOptions } from "@tanstack/react-query";
import { getMyImport } from "./import.functions";

export const importOptions = () =>
  queryOptions({ queryKey: ["user", "import"], queryFn: () => getMyImport() });
