import type { ReactNode } from "react";
import { pageSectionClassName, shellClassName } from "../ui";
import { ExamplePageHeading } from "./ExamplePageHeading";
import { SiteHeader } from "./SiteHeader";
import { SiteFooter } from "./SiteFooter";

export function ExamplePage({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <main className={shellClassName}>
      <SiteHeader />
      <section
        className={`${pageSectionClassName} mt-8`}
        aria-labelledby="example-title"
      >
        <ExamplePageHeading
          id="example-title"
          title={title}
          description={description}
        />
        {children}
      </section>
      <SiteFooter label={`@ericchen1990/pano-view · ${title}`} />
    </main>
  );
}
