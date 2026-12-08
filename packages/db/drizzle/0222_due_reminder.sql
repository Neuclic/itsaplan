CREATE TABLE "due_reminder" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"issue_id" integer NOT NULL,
	"due_date" date NOT NULL,
	"kind" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "due_reminder_once" UNIQUE("user_id","issue_id","due_date","kind"),
	CONSTRAINT "due_reminder_kind_check" CHECK ("due_reminder"."kind" IN ('due', 'overdue'))
);
--> statement-breakpoint
ALTER TABLE "due_reminder" ADD CONSTRAINT "due_reminder_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "due_reminder" ADD CONSTRAINT "due_reminder_issue_id_issue_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "due_reminder_issue_idx" ON "due_reminder" USING btree ("issue_id");