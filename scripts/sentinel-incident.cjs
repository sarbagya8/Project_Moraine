module.exports = async function updateIncident({
  github,
  context,
  env = process.env,
}) {
  const { owner, repo } = context.repo;
  const { STATE, KIND } = env;
  const scope = KIND === "daily" ? "availability" : "review";
  const title = "MORAINE Sentinel · " + scope + " failed";
  const issues = await github.paginate(github.rest.issues.listForRepo, {
    owner,
    repo,
    creator: "github-actions[bot]",
    state: "open",
  });
  const incident = issues.find(
    (i) => i.title === title && i.body?.startsWith("Sentinel check failed."),
  );
  const link =
    env.GITHUB_SERVER_URL +
    "/" +
    owner +
    "/" +
    repo +
    "/actions/runs/" +
    context.runId;
  if ((!STATE || STATE === "failed") && !incident) {
    await github.rest.issues.create({
      owner,
      repo,
      title,
      body:
        "Sentinel check failed. Review the [workflow summary](" + link + ").",
    });
  } else if (incident && STATE === "healthy") {
    const target = { owner, repo, issue_number: incident.number };
    await github.rest.issues.createComment({
      ...target,
      body: "Recovered. [Review results](" + link + ")",
    });
    await github.rest.issues.update({ ...target, state: "closed" });
  }
};
