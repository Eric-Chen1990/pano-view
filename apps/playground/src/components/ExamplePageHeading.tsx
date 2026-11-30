import type { ComponentProps } from "react";
import { usePlaygroundLanguage } from "../i18n/language";
import { matchPlaygroundRoute, PLAYGROUND_NAV_GROUPS } from "../routes";
import { eyebrowClassName } from "../ui";
import { PageHeading } from "./PageHeading";

function useExampleCategoryLabel() {
  const { t } = usePlaygroundLanguage();
  const { group } = matchPlaygroundRoute(window.location.pathname);
  const category = PLAYGROUND_NAV_GROUPS.find(({ id }) => id === group);
  return category ? t(category.label) : undefined;
}

export function ExampleCategory() {
  const label = useExampleCategoryLabel();
  return label ? <p className={eyebrowClassName}>{label}</p> : null;
}

export function ExamplePageHeading(props: Omit<ComponentProps<typeof PageHeading>, "eyebrow">) {
  const label = useExampleCategoryLabel();
  return <PageHeading {...props} eyebrow={label} />;
}
