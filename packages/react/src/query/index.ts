import {
  useQuery,
  type QueryKey,
  type UseQueryOptions,
  type UseQueryResult,
} from "@tanstack/react-query";
import type { Guard, Infer, Issue, ParseContext, ParseResult, Schema } from "driftshield";
import { useCallback } from "react";
import { useGuard } from "../context";
import { contextOf, throwOnStrictDrift } from "../strict";

/**
 * Returns a function for TanStack Query's `select` option that parses the raw response with
 * `guard.parse`. In strict mode drift throws, which TanStack turns into the query's `error`.
 *
 * Create it once (module level or `useMemo`) so TanStack can memoise the selected data.
 */
export function guardSelect<S extends Schema>(
  guard: Guard,
  schema: S,
  context?: ParseContext,
): (raw: unknown) => Infer<S> {
  return (raw) => guard.parse(schema, raw, context);
}

/** `useQuery` options without `select`, which `useSafeQuery` supplies. */
export type SafeQueryOptions<
  S extends Schema,
  TQueryFnData = unknown,
  TError = Error,
  TQueryKey extends QueryKey = QueryKey,
> = Omit<UseQueryOptions<TQueryFnData, TError, ParseResult<Infer<S>>, TQueryKey>, "select">;

/** The `useQuery` result with parsed `data`, plus the drift `issues` found in it. */
export type UseSafeQueryResult<T, TError = Error> = UseQueryResult<T, TError> & {
  issues: Issue[];
};

const EMPTY: Issue[] = [];

/**
 * `useQuery` that parses the response with the provider's guard.
 * Returns the query result with typed `data` and `issues`. In strict mode drift throws a
 * `DriftError` during render, for `<DriftBoundary>` to catch.
 */
export function useSafeQuery<
  S extends Schema,
  TQueryFnData = unknown,
  TError = Error,
  TQueryKey extends QueryKey = QueryKey,
>(
  schema: S,
  options: SafeQueryOptions<S, TQueryFnData, TError, TQueryKey>,
  context?: ParseContext,
): UseSafeQueryResult<Infer<S>, TError> {
  const guard = useGuard();
  const schemaName = context?.schemaName;
  const url = context?.url;
  const select = useCallback(
    (raw: TQueryFnData) => guard.safeParse(schema, raw, contextOf(schemaName, url)),
    [guard, schema, schemaName, url],
  );
  const query = useQuery<TQueryFnData, TError, ParseResult<Infer<S>>, TQueryKey>({
    ...options,
    select,
  });

  const parsed = query.data;
  if (parsed) throwOnStrictDrift(guard, schema, parsed.issues, context);

  return withParsedData(query);
}

/**
 * Wraps the query result so `data` is the parsed value and `issues` is added. Every other read
 * is forwarded to the original result, which keeps TanStack's tracking of the fields a
 * component reads (it uses getters or a Proxy depending on the version).
 */
function withParsedData<T, TError>(
  query: UseQueryResult<ParseResult<T>, TError>,
): UseSafeQueryResult<T, TError> {
  return new Proxy(query, {
    get(target, key) {
      if (key === "data") return target.data?.data;
      if (key === "issues") return target.data?.issues ?? EMPTY;
      return Reflect.get(target, key);
    },
    has(target, key) {
      return key === "issues" || Reflect.has(target, key);
    },
    ownKeys(target) {
      return [...Reflect.ownKeys(target), "issues"];
    },
    getOwnPropertyDescriptor(target, key) {
      if (key === "issues") {
        return {
          configurable: true,
          enumerable: true,
          writable: false,
          value: target.data?.issues ?? EMPTY,
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  }) as unknown as UseSafeQueryResult<T, TError>;
}
