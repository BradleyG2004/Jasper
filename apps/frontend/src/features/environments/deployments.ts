import type { EnvDeployment } from '@eenv/shared';

export interface DeployedApplication {
  applicationCode: string;
  applicationLabel: string;
  /** Latest deployment: the version running now. */
  current: EnvDeployment;
  /** Earlier deployments, latest first. */
  previous: EnvDeployment[];
}

/**
 * Groups an environment's deployment history by application, alphabetically by label.
 * Within an application the latest deployment (by date; the API order breaks ties) is current.
 */
export function deployedApplications(history: readonly EnvDeployment[]): DeployedApplication[] {
  const byApp = new Map<string, EnvDeployment[]>();
  for (const deployment of history) {
    const list = byApp.get(deployment.applicationCode) ?? [];
    list.push(deployment);
    byApp.set(deployment.applicationCode, list);
  }
  return [...byApp.values()]
    .flatMap((list) => {
      // Stable sort: same-day deployments keep the API's latest-first order.
      const [current, ...previous] = [...list].sort((a, b) =>
        b.deployedOn.localeCompare(a.deployedOn),
      );
      return current
        ? [
            {
              applicationCode: current.applicationCode,
              applicationLabel: current.applicationLabel,
              current,
              previous,
            },
          ]
        : [];
    })
    .sort((a, b) => a.applicationLabel.localeCompare(b.applicationLabel, 'fr'));
}
