export const typeDefs = `#graphql
  type User {
    _id: ID!
    scoutRego: String
    displayName: String!
    firstName: String
    lastName: String
    preferredName: String
    scoutName: String
    status: String
    gender: String
    dob: String
    section: String
    Section: String
    email: String!
    phone: String
    taskAvailabity: Int
    taskAvailability: Int
    family: Family
    Family: Family
    parentGardian: [User]
    ParentGardian: [User]
    role: [Role]
    skills: [Skill]
    myTasks: [Task]
    accountStatus: String
  }

  input updateUser {
    _id: ID
    scoutRego: String
    displayName: String
    firstName: String
    lastName: String
    preferredName: String
    scoutName: String
    status: String
    gender: String
    dob: String
    section: String
    email: String
    phone: String
    taskAvailabity: Int
  }

  input addUser {
    firstName: String!
    lastName: String!
    email: String!
    password: String!
  }

  type BoardPost {
    _id: ID!
    title: String
    content: String
    image: String
    isPublic: Boolean
    expiryDate: String
    createdBy: User
    Priority: Int
    priority: Int
  }

  input updateBoardPost {
    title: String
    content: String
    image: String
    isPublic: Boolean
    expiryDate: String
    Priority: Int
    priority: Int
  }

  type Event {
    _id: ID!
    title: String!
    organisor: User
    startDate: String
    endDate: String
    isPublic: Boolean
    description: String
    location: String
    attending: [User]
    plan: String
    riskManagement: String
    status: String
    cost: Float
  }

  input updateEvent {
    title: String
    organisor: updateUser
    startDate: String
    endDate: String
    isPublic: Boolean
    description: String
    location: String
    attending: [updateUser]
    plan: String
    riskManagement: String
    status: String
    cost: Float
  }

  type Family {
    _id: ID!
    users: [User]
  }

  type Payment {
    _id: ID!
    reckonId: String
    familyId: Family
    items: [String]
    total: Int
    status: String
  }

  type Role {
    _id: ID!
    name: String
    prequistes: String
    requiredTraining: String
    RequiredTraining: String
    reportsTo: Role
    ReportsTo: Role
    isUniformed: Boolean
  }

  type Skill {
    _id: ID!
    name: String
    isActiveForUser: Boolean
    parentId: ID
    parent: Skill
    children: [Skill]
    scope: String
    groupId: ID
    group: Group
    status: String
    createdByUserId: ID
    taskCount: Int
    userCount: Int
  }

  input updateSkill {
    _id: ID
    name: String
    parentId: ID
    isActiveForUser: Boolean
  }

  input createSkillInput {
    name: String!
    parentId: ID
    groupId: ID
  }

  input updateSkillCatalogInput {
    name: String
    parentId: ID
    status: String
  }

  type Task {
    _id: ID!
    name: String
    Name: String
    requiredSkills: [Skill]
    dueDate: String
    duration: Float
    responsible: [User]
    units: [Unit]
    createdBy: User
    priority: Int
    Priority: Int
    description: String
    status: String
    parentTaskId: ID
    parent: Task
    descendantCount: Int
    isStub: Boolean
    completedAt: String
    origin: String
    group: TaskGroup
    progress: Int
  }

  type TaskUpdate {
    _id: ID!
    note: String!
    progress: Int
    createdAt: String!
    author: User
    canDelete: Boolean!
  }

  type AppNotification {
    _id: ID!
    kind: String!
    title: String!
    body: String
    url: String!
    groupName: String
    read: Boolean!
    createdAt: String!
  }

  type NotificationFeed {
    unreadCount: Int!
    items: [AppNotification!]!
  }

  type NotificationSettings {
    notifyAssigned: Boolean!
    notifyTaskActivity: Boolean!
    notifyUnitActivity: Boolean!
    pushAvailable: Boolean!
    vapidPublicKey: String
  }

  input notificationSettingsInput {
    notifyAssigned: Boolean
    notifyTaskActivity: Boolean
    notifyUnitActivity: Boolean
  }

  input pushSubscriptionInput {
    endpoint: String!
    p256dh: String!
    auth: String!
    userAgent: String
  }

  type TaskFollow {
    taskId: ID!
    following: Boolean!
    "onTask, created or reported when they hear about it without choosing to; otherwise null"
    reason: String
  }

  type TaskProgressLog {
    taskId: ID!
    progress: Int
    canPost: Boolean!
    entries: [TaskUpdate!]!
  }

  type TaskGroup {
    _id: ID!
    name: String!
    slug: String!
  }

  type MyTaskStats {
    openCount: Int!
    availability: Int!
    overCapacity: Boolean!
    completedLast7Days: Int!
    completedLast30Days: Int!
    completedTotal: Int!
  }

  type Contribution {
    user: User!
    openAssigned: Int!
    completed: Int!
    availability: Int!
    lastCompletedAt: String
  }

  type ReportPage {
    groupName: String!
    slug: String!
    publicReportsEnabled: Boolean!
    requireMemberReportApproval: Boolean!
    logoUrl: String
    tasksEnabled: Boolean!
    signedIn: Boolean!
    isMember: Boolean!
  }

  type Report {
    _id: ID!
    kind: String!
    title: String!
    description: String
    location: String
    reporterName: String
    reporterContact: String
    reporter: User
    assignToReporter: Boolean
    status: String!
    createdAt: String
    task: Task
  }

  input submitReportInput {
    groupSlug: String!
    kind: String!
    title: String!
    description: String
    location: String
    reporterName: String
    reporterContact: String
    assignToMe: Boolean
    website: String
  }

  type SubmitReportResult {
    status: String!
    message: String!
    task: Task
  }

  type AppFeedback {
    _id: ID!
    kind: String!
    title: String!
    details: String
    pageUrl: String
    userAgent: String
    status: String!
    adminNote: String
    createdAt: String
    updatedAt: String
    user: User
    groupName: String
  }

  type AppFeedbackCounts {
    new: Int!
    planned: Int!
    done: Int!
    declined: Int!
  }

  input appFeedbackInput {
    kind: String!
    title: String!
    details: String
    pageUrl: String
  }

  "How the task made from an approved report should look. Anything left out keeps the default."
  input approveReportInput {
    name: String
    description: String
    dueDate: String
    duration: Float
    priority: Int
    "Who does it. Leave out to use the reporter's offer; an empty list leaves it unassigned."
    personIds: [ID!]
    unitIds: [ID!]
    skillIds: [ID!]
  }

  input groupReportSettingsInput {
    publicReportsEnabled: Boolean
    requireMemberReportApproval: Boolean
    "Empty string removes the logo."
    logoUrl: String
  }

  input updateTask {
    _id: ID
    name: String
    requiredSkills: [updateSkill]
    dueDate: String
    duration: Float
    responsible: [updateUser]
    units: [updateUnit]
    createdBy: updateUser
    priority: Int
    description: String
    status: String
    parentTaskId: ID
  }

  input outlineTaskInput {
    name: String!
    children: [outlineTaskInput!]
    responsible: [updateUser]
    units: [updateUnit]
    requiredSkills: [updateSkill]
    priority: Int
    duration: Float
  }

  type Unit {
    _id: ID!
    name: String!
    members: [User]
  }

  type UnitBucket {
    unit: Unit!
    tasks: [Task!]!
    allocated: Int!
    total: Int!
  }

  input updateUnit {
    _id: ID
    name: String
  }

  input createUnitInput {
    name: String!
  }

  type Auth {
    token: ID!
    user: User
  }

  type Stat {
    name: String
    value: String
  }

  type Group {
    _id: ID!
    name: String!
    slug: String!
    status: String
    enabledModules: EnabledModules!
    publicReportsEnabled: Boolean
    requireMemberReportApproval: Boolean
    logoUrl: String
  }

  type EnabledModules {
    tasks: Boolean!
    events: Boolean!
    noticeBoard: Boolean!
    memberStats: Boolean!
    skills: Boolean!
  }

  type Permissions {
    roles: [String]
    canManageTasks: Boolean
    canManageEvents: Boolean
    canManagePosts: Boolean
    canManageMembers: Boolean
    canManageGroupModules: Boolean
    canViewAllUnitBuckets: Boolean
    canReviewReports: Boolean
    isPlatformAdmin: Boolean
  }

  type AdminGroup {
    _id: ID!
    name: String!
    slug: String!
    status: String
    memberCount: Int!
  }

  input createGroupInput {
    name: String!
    slug: String!
  }

  input updateGroupInput {
    name: String
    slug: String
    status: String
  }

  input updateGroupModulesInput {
    tasks: Boolean
    events: Boolean
    noticeBoard: Boolean
    memberStats: Boolean
  }

  input addMemberInput {
    email: String!
    roleIds: [ID]
  }

  type InviteMemberResult {
    user: User!
    invitationSent: Boolean!
  }

  type Query {
    publicGroup(slug: String!): Group
    boardPosts(groupSlug: String): [BoardPost]
    events(groupSlug: String): [Event]
    singleEvent(eventId: ID!, groupSlug: String): Event
    userTasks(userId: ID): [Task]
    suggestedTasks(numberOfTasks: Int, userSkills: [updateSkill], userId: ID): [Task]
    tasks: [Task]
    singleTask(taskId: ID!): Task
    taskProgressLog(taskId: ID!): TaskProgressLog!
    notifications(limit: Int): NotificationFeed!
    notificationSettings: NotificationSettings!
    taskFollow(taskId: ID!): TaskFollow!
    units: [Unit]
    singleUnit(unitId: ID!): Unit
    unitBuckets: [UnitBucket!]!
    unassignedTasks: [Task!]!
    members: [User]
    singleMember(userId: ID!): User
    me: User
    pageSkills(userId: ID): [Skill]
    groupSkills(includeArchived: Boolean): [Skill]
    platformSkills: [Skill]
    adminGroupSkills(includeArchived: Boolean): [Skill]
    myStats(userId: ID): [Stat]
    roles: [Role]
    myPermissions: Permissions
    myGroups: [Group]
    activeGroup: Group
    adminGroups: [AdminGroup]
    orphanedUsers: [User]
    adminGroupMembers(groupId: ID!): [User]
    myTasks(includeCompleted: Boolean): [Task!]!
    myTaskStats: MyTaskStats!
    openTasksAllGroups(limit: Int, groupSlug: String): [Task!]!
    contributions(days: Int): [Contribution!]!
    reportPage(slug: String!): ReportPage
    pendingReports: [Report!]!
    myAppFeedback: [AppFeedback!]!
    adminAppFeedback(status: String): [AppFeedback!]!
    adminAppFeedbackCounts: AppFeedbackCounts!
  }

  type Mutation {
    addUser(user: addUser!): Auth
    login(email: String!, password: String!): Auth
    updateUser(user: updateUser!): User
    updateUserTime(taskAvailabity: Int!): User
    assignUserSkill(skillId: ID, userId: ID): User
    removeUserSkill(skillId: ID, userId: ID): User
    createSkill(skill: createSkillInput!): Skill
    updateSkillCatalog(skillId: ID!, skill: updateSkillCatalogInput!): Skill
    archiveSkill(skillId: ID!): Skill
    promoteGroupSkill(skillId: ID!): Skill
    mergeSkills(targetId: ID!, sourceIds: [ID!]!): Skill
    createPlatformSkill(skill: createSkillInput!): Skill
    assignUserTask(taskId: ID!, userId: ID): User
    removeUserFromTask(taskId: ID!, userId: ID): User
    addBoardPost(postData: updateBoardPost!): BoardPost
    updateBoardPost(postId: ID!, postData: updateBoardPost): BoardPost
    deleteBoardPost(postId: ID!): BoardPost
    addEvent(eventData: updateEvent!): Event
    updateEvent(eventId: ID!, eventData: updateEvent!): Event
    deletEvent(eventId: ID!): Event
    deleteEvent(eventId: ID!): Event
    joinEvent(eventId: ID!): Event
    leaveEvent(eventId: ID!): Event
    setEventAttendee(eventId: ID!, userId: ID!, attending: Boolean!): Event
    addTask(taskData: updateTask!): Task
    addTasks(roots: [outlineTaskInput!]!, units: [updateUnit], parentTaskId: ID): [Task!]!
    updateTask(taskId: ID!, taskData: updateTask!): Task
    deleteTask(taskId: ID!): Task
    setTaskStatus(taskId: ID!, status: String!): Task
    addTaskUpdate(taskId: ID!, note: String!, progress: Int): TaskUpdate!
    deleteTaskUpdate(updateId: ID!): Boolean!
    markNotificationsRead(ids: [ID!]): Int!
    updateNotificationSettings(settings: notificationSettingsInput!): NotificationSettings!
    savePushSubscription(subscription: pushSubscriptionInput!): Boolean!
    removePushSubscription(endpoint: String!): Boolean!
    setTaskFollowing(taskId: ID!, following: Boolean!): TaskFollow!
    setTaskUnits(taskId: ID!, unitIds: [ID!]!): Task
    addUnit(unit: createUnitInput!): Unit
    updateUnit(unitId: ID!, unit: updateUnit!): Unit
    deleteUnit(unitId: ID!): Unit
    setUnitMembers(unitId: ID!, userIds: [ID!]!): Unit
    inviteMember(member: addMemberInput!): InviteMemberResult
    resendInvite(userId: ID!): InviteMemberResult
    setMemberStatus(userId: ID!, status: String!): User
    removeMember(userId: ID!): User
    updateMember(userId: ID!, user: updateUser!): User
    assignMemberRole(userId: ID!, roleId: ID!): User
    removeMemberRole(userId: ID!, roleId: ID!): User
    createGroup(group: createGroupInput!): AdminGroup
    updateGroup(groupId: ID!, group: updateGroupInput!): AdminGroup
    updateGroupModules(modules: updateGroupModulesInput!): Group
    assignUserToGroup(userId: ID!, groupId: ID!, roleIds: [ID]): User
    removeUserFromGroup(userId: ID!, groupId: ID!): User
    submitReport(report: submitReportInput!): SubmitReportResult!
    approveReport(reportId: ID!, task: approveReportInput): Report
    rejectReport(reportId: ID!): Report
    updateGroupReportSettings(settings: groupReportSettingsInput!): Group
    submitAppFeedback(feedback: appFeedbackInput!): AppFeedback!
    updateAppFeedback(feedbackId: ID!, status: String, adminNote: String): AppFeedback!
  }
`;
