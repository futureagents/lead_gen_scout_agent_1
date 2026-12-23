import { ExternalLink } from "@/components/app/lead/external-link";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { ContactRow, VerifyStatus } from "@/lib/database.types";

/** Only "valid" is usable. "catch-all" and "unknown" are risky. */
function EmailBadge({ status }: { status: VerifyStatus | null }) {
  if (status === null) return <Badge variant="outline">Not checked</Badge>;
  if (status === "valid") return <Badge>Valid</Badge>;
  if (status === "catch-all" || status === "unknown") {
    return <Badge variant="secondary">Risky</Badge>;
  }
  return <Badge variant="destructive">Invalid</Badge>;
}

export function ContactsCard({
  contacts,
  phones,
  emails,
  searched,
}: {
  contacts: ContactRow[];
  /** The business's own phones and emails, not tied to a person. */
  phones: string[];
  emails: string[];
  searched: boolean;
}) {
  const general = [...phones, ...emails];
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Contacts</h2>
        </CardTitle>
        <CardDescription>
          The people who can say yes. Scout never contacts them: you do.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {contacts.length === 0 ? (
          <p className="text-muted-foreground">
            {searched
              ? "No decision maker found yet. Press “Find contacts” to look."
              : "No contacts yet. Press “Find contacts” and Scout looks for the owner or manager."}
          </p>
        ) : (
          <ul className="flex flex-col divide-y">
            {contacts.map((contact) => (
              <li
                key={contact.id}
                className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0"
              >
                <span className="font-medium break-words">
                  {contact.full_name ?? "Name not known"}
                </span>
                {contact.role ? (
                  <span className="break-words text-muted-foreground">
                    {contact.role}
                  </span>
                ) : null}
                {contact.email ? (
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="break-all">{contact.email}</span>
                    <EmailBadge status={contact.verify_status} />
                  </span>
                ) : null}
                {contact.phone ? <span>{contact.phone}</span> : null}
                <span className="flex flex-wrap gap-x-3 text-muted-foreground">
                  {contact.linkedin_url ? (
                    <ExternalLink href={contact.linkedin_url}>
                      LinkedIn
                    </ExternalLink>
                  ) : null}
                  {contact.source_url ? (
                    <ExternalLink href={contact.source_url}>
                      Source
                    </ExternalLink>
                  ) : (
                    <span>
                      Source:{" "}
                      {contact.source === "hunter" ? "Hunter" : "their website"}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
        {general.length > 0 ? (
          <div className="flex flex-col gap-1 border-t pt-3">
            <h3 className="text-muted-foreground">Business phone and email</h3>
            <ul className="flex flex-col gap-1">
              {general.map((value) => (
                <li key={value} className="break-all">
                  {value}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
