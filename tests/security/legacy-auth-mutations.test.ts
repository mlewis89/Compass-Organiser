/**
 * Password login and self-service account creation were removed.
 * Clerk is the only sign-in path. These mutations must stay out of the schema
 * and the resolver map so a signed-in member cannot mint users or probe hashes.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildSchema } from "graphql";
import { typeDefs } from "../../lib/graphql/typeDefs";
import { resolvers } from "../../lib/graphql/resolvers";

test("addUser and login are not GraphQL mutations", () => {
  const schema = buildSchema(typeDefs);
  const mutation = schema.getMutationType();
  assert.ok(mutation, "Mutation type is missing");

  const fields = mutation.getFields();
  assert.equal(Object.hasOwn(fields, "addUser"), false);
  assert.equal(Object.hasOwn(fields, "login"), false);
  assert.equal(schema.getType("addUser"), undefined);
  assert.equal(schema.getType("Auth"), undefined);
  assert.ok(fields.inviteMember, "inviteMember should still be the membership path");

  const mutationResolvers = resolvers.Mutation as Record<string, unknown>;
  assert.equal(Object.hasOwn(mutationResolvers, "addUser"), false);
  assert.equal(Object.hasOwn(mutationResolvers, "login"), false);
  assert.equal(typeof mutationResolvers.inviteMember, "function");
});
