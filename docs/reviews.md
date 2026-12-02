# Ratings and reviews

Mark as complete immediately opens a review form. The owner must publish a 1–5 star rating and a written review (up to 1000 characters) before completion succeeds. Cancelling leaves the post active. Completion and the review are saved atomically. Post details asks the owner to choose a linked student if there are multiple eligible chats; no eligible chat means completion is unavailable until both students exchange messages. The other student can also review from the completed post’s chat. Both students must have sent a normal message, and one must own the post. Closing a chat does not complete a post or prevent reviewing a completed post.

Each student can review the other once per post. Publishing is explicit; published reviews cannot be edited through the app. Retries return the original review rather than creating duplicates. Reviews remain on profiles if a post is reopened or the post/chat is deleted. Profile deletion removes associated reviews.

Personal and public profiles show the average, total review count, and paginated feedback. Reviews are visible to confirmed, signed-in Waterloo students. The database enforces eligibility, author identity, rating limits, uniqueness, and read permissions; clients cannot directly insert, edit, or delete reviews.

## Deployment

Apply `supabase/migrations/202611240001_reviews.sql` followed by `supabase/migrations/202612010001_required_completion_review.sql` through the normal Supabase migration process before deploying this branch. It depends on the existing messages.post_id and posts.completed_at migrations. No hosted database changes have been applied by this implementation.

## Local testing

Run the app with `EXPO_PUBLIC_DEMO_MODE=1`. Open `/chat/baking-chat`, select Mark as complete. Verify cancelling leaves the post active, and publishing is disabled until both stars and feedback are provided. Publish review & complete saves both together. View profile reviews opens Maya's profile with the new rating. Alex's own profile includes a seeded example review. Demo data resets on page reload.

`npm run test:backend` covers eligibility, invalid submissions, permissions, reciprocal reviews, duplicate retries, aggregates, and preservation across reopening/deletion. `npm run typecheck` checks client integration. The completion-to-review-to-profile flow has also been verified in Chrome with local demo data.

## Scope

Eligibility is based on a completed post and participation in a linked chat; it does not independently verify that an exchange occurred. The prompt currently follows the chat's current linked post. Reviews of earlier posts remain on profiles, but there is no separate past-exchange review inbox. Re-completing a reopened post reuses the existing immutable review for the selected student. Native device testing remains outstanding.

## Reciprocal review prompt

When a completed post belongs to the other student, opening its chat automatically opens the review form if the current student is eligible and has not reviewed yet. The chat keeps a “Rate your exchange” reminder if the form is dismissed. Returning to the screen refreshes eligibility and existing reviews. Publishing a reciprocal review does not change the owner's completion status or the conversation status.

Demo: open `/chat/moving-chat` as Alex. Jordan owns the completed moving post, so Alex is prompted to review Jordan. Publish a rating and written review, then view Jordan's profile. The baking chat still covers owner completion.
