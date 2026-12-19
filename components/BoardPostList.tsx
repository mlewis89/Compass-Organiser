"use client";

import { useQuery } from "@apollo/client";
import { useState } from "react";
import { Icon } from "semantic-ui-react";
import { QUERY_BOARDPOST } from "@/lib/client/queries";
import type { BoardPost } from "@/lib/client/types";
import { usePermissions } from "@/lib/client/usePermissions";
import BoardPostFormModal from "@/components/BoardPostFormModal";
import { Avatar, EmptyState, Panel, SkeletonRows } from "@/components/ui/Panel";

function authorName(post: BoardPost) {
  const author = post.createdBy;
  return author?.preferredName || author?.firstName || author?.displayName || "";
}

/** Notice feed: short posts with the author, newest first, like a team channel. */
export default function BoardPostList({
  groupSlug,
  compact = false,
}: {
  groupSlug?: string;
  compact?: boolean;
}) {
  const { data, loading, refetch } = useQuery<{ boardPosts: BoardPost[] }>(QUERY_BOARDPOST, {
    variables: { groupSlug },
  });
  const { permissions } = usePermissions();
  const [editPost, setEditPost] = useState<BoardPost | null>(null);
  const [showFormModal, setShowFormModal] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const all = data?.boardPosts ?? [];
  const limit = compact && !expanded ? 3 : all.length;
  const posts = all.slice(0, limit);

  return (
    <>
      <Panel
        title="Notices"
        action={
          permissions.canManagePosts ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setEditPost(null);
                setShowFormModal(true);
              }}
            >
              <Icon name="plus" /> Post
            </button>
          ) : null
        }
      >
        {loading && !data ? (
          <SkeletonRows count={2} />
        ) : posts.length === 0 ? (
          <EmptyState title="No notices">
            {permissions.canManagePosts ? "Share news with everyone in the group." : "All quiet for now."}
          </EmptyState>
        ) : (
          <ul className="notice-feed">
            {posts.map((post) => {
              const name = authorName(post);
              return (
                <li key={post._id} className="notice">
                  {post.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img className="notice-image" src={post.image} alt="" />
                  ) : null}
                  <div className="notice-body">
                    <div className="notice-head">
                      <h3>{post.title}</h3>
                      {permissions.canManagePosts ? (
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Edit ${post.title ?? "notice"}`}
                          onClick={() => {
                            setEditPost(post);
                            setShowFormModal(true);
                          }}
                        >
                          <Icon name="pencil" />
                        </button>
                      ) : null}
                    </div>
                    {post.content ? <p>{post.content}</p> : null}
                    {name ? (
                      <span className="notice-author">
                        <Avatar name={name} size="sm" />
                        {name}
                        {Number(post.Priority ?? 0) > 0 ? (
                          <span className="pill pill-brand">
                            <Icon name="pin" /> Pinned
                          </span>
                        ) : null}
                        {!post.isPublic ? <span className="pill pill-muted">Members only</span> : null}
                      </span>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {all.length > limit ? (
          <button type="button" className="work-toggle" onClick={() => setExpanded(true)}>
            Show {all.length - limit} more
          </button>
        ) : null}
      </Panel>
      {showFormModal ? (
        <BoardPostFormModal
          post={editPost}
          open={showFormModal}
          groupSlug={groupSlug}
          onClose={() => setShowFormModal(false)}
          onSaved={() => {
            setShowFormModal(false);
            void refetch();
          }}
          onDeleted={() => {
            setShowFormModal(false);
            void refetch();
          }}
        />
      ) : null}
    </>
  );
}
