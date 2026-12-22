import { queryOptions } from "@tanstack/react-query";
import { getMyLastImport } from "./import.functions";

export const lastImportOptions = () =>
  queryOptions({ queryKey: ["user", "lastImport"], queryFn: () => getMyLastImport() });
