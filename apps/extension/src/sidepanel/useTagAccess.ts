import { useEffect, useState } from "react";

import type { Identity } from "~/auth/cognito";
import { ask } from "~/bridge/api";
import type { TagAccess } from "~/service/client";
import { TagAccessState } from "~/ui/contract";

const IDLE: TagAccessState = { appId: "", status: "idle", reason: "" };

const answered = (appId: string, answer: TagAccess): TagAccessState => ({
  appId,
  status: answer.allowed ? "allowed" : "refused",
  reason: answer.reason,
  ...(answer.org ? { org: answer.org } : {}),
});

/**
 * May this account deploy this tag? Asked as soon as the page names one, so a refusal is known
 * before the recording rather than after it.
 *
 * A transport failure — a background older than this panel, a service that cannot be reached —
 * leaves the question unanswered rather than answered "no": the panel would be inventing a
 * refusal it was never told. The deploy endpoints check again and refuse there, with the reason,
 * so nothing is let through by this being generous.
 *
 * `revision` moves when Settings switches the service, and the question goes to the new one.
 */
export const useTagAccess = (identity: Identity | null, appId: string, revision: number): TagAccessState => {
  const [tagAccess, setTagAccess] = useState<TagAccessState>(IDLE);

  useEffect(() => {
    if (!identity || !appId) {
      setTagAccess(IDLE);
      return;
    }
    let current = true;
    setTagAccess({ appId, status: "checking", reason: "" });
    ask({ type: "service/tag-access", appId })
      .then((answer) => current && setTagAccess(answered(appId, answer)))
      .catch(() => current && setTagAccess({ appId, status: "idle", reason: "" }));
    return () => {
      current = false;
    };
  }, [identity, appId, revision]);

  return tagAccess;
};
