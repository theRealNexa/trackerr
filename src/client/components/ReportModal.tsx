import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { call, client, errorMessage , rpc} from "@/lib/api";
import { useMe, useTeam } from "@/lib/session";
import { readDraft, useDraft } from "@/lib/drafts";
import { longDate } from "@/lib/format";
import { Button, FormError, Textarea } from "./ui";
import { Modal } from "./ui/Modal";
import { useToast } from "./ui/Toast";

const MAX = 2000;

export interface ReportTarget {
  date: string;
  milestoneId: string | null;
  milestoneName: string;
  existing?: string | null;
  locksAt: string;
}

export function ReportModal({ target, onClose }: { target: ReportTarget | null; onClose: () => void }) {
  const { teamId } = useTeam();
  const userId = useMe().data?.user?.id;
  const qc = useQueryClient();
  const toast = useToast();
  const [body, setBody] = useState("");
  const [restored, setRestored] = useState(false);
  const [hydratedKey, setHydratedKey] = useState<string | null>(null);

  // One draft per person, team, day and milestone, so drafts never mix.
  const baseline = target?.existing ?? "";
  const draftKey = target && userId ? `${userId}:${teamId}:report:${target.date}:${target.milestoneId ?? "free"}` : null;

  useEffect(() => {
    const saved = draftKey ? readDraft<string>(draftKey) : null;
    if (saved && saved.trim() && saved !== baseline) {
      setBody(saved);
      setRestored(true);
    } else {
      setBody(baseline);
      setRestored(false);
    }
    setHydratedKey(draftKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  // Only autosave once this target's draft has been loaded, so stale text can't overwrite it.
  const discard = useDraft(hydratedKey === draftKey ? draftKey : null, body, body.trim() !== "" && body !== baseline);

  const m = useMutation({
    mutationFn: () =>
      call(client.teams[":teamId"].reports.$put(rpc({ param: { teamId }, json: { date: target!.date, milestoneId: target!.milestoneId, body } }))),
    onSuccess: (r) => {
      discard();
      toast(r.created ? "Report submitted." : "Report updated.");
      qc.invalidateQueries({ queryKey: ["team", teamId] });
      onClose();
    },
  });

  return (
    <Modal
      open={!!target}
      onClose={onClose}
      title={target?.milestoneName ?? ""}
      description={
        target && (
          <span className="font-mono text-xs tabular">
            {longDate(target.date)} <span aria-hidden>/</span> editable until {target.locksAt}
          </span>
        )
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => m.mutate()} loading={m.isPending} disabled={body.trim().length < 3}>
            {target?.existing ? "Update report" : "Submit report"}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          m.mutate();
        }}
        className="space-y-3"
      >
        <FormError message={m.error ? errorMessage(m.error) : null} />
        {restored && (
          <p className="flex items-center justify-between gap-3 rounded-md bg-brand-soft px-3 py-2 text-xs text-brand-ink">
            <span>Restored your unsent draft.</span>
            <button
              type="button"
              className="font-medium underline"
              onClick={() => {
                discard();
                setBody(baseline);
                setRestored(false);
              }}
            >
              Discard
            </button>
          </p>
        )}
        <label htmlFor="report-body" className="sr-only">
          Report
        </label>
        <Textarea
          id="report-body"
          autoFocus
          value={body}
          onChange={(e) => setBody(e.target.value.slice(0, MAX))}
          placeholder={target?.milestoneId ? "What did you accomplish on this milestone today?" : "What else did you work on today?"}
          className="min-h-44 text-[15px]"
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && body.trim().length >= 3) m.mutate();
          }}
        />
        <div className="flex justify-between text-xs text-muted">
          <span>Be specific. Your team reads this.</span>
          <span className="font-mono tabular">
            {body.length}/{MAX}
          </span>
        </div>
      </form>
    </Modal>
  );
}