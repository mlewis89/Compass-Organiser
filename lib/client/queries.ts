import { gql } from "@apollo/client";

export const QUERY_PUBLIC_GROUP = gql`
  query PublicGroup($slug: String!) {
    publicGroup(slug: $slug) {
      _id
      name
      slug
      status
      enabledModules {
        tasks
        events
        noticeBoard
        memberStats
        skills
      }
    }
  }
`;

export const QUERY_BOARDPOST = gql`
  query boardPosts($groupSlug: String) {
    boardPosts(groupSlug: $groupSlug) {
      title
      isPublic
      image
      expiryDate
      createdBy {
        displayName
        scoutName
        _id
        firstName
        preferredName
      }
      content
      _id
      Priority
    }
  }
`;

export const QUERY_EVENTS = gql`
  query Events($groupSlug: String) {
    events(groupSlug: $groupSlug) {
      _id
      title
      organisor {
        _id
        displayName
      }
      startDate
      endDate
      isPublic
      description
      location
      status
    }
  }
`;

export const QUERY_SINGLE_EVENT = gql`
  query SingleEvent($eventId: ID!, $groupSlug: String) {
    singleEvent(eventId: $eventId, groupSlug: $groupSlug) {
      _id
      attending {
        _id
        displayName
      }
      cost
      description
      endDate
      isPublic
      location
      organisor {
        displayName
      }
      plan
      riskManagement
      startDate
      status
      title
    }
  }
`;

export const QUERY_SINGLE_TASK = gql`
  query SingleTask($taskId: ID!) {
    singleTask(taskId: $taskId) {
      _id
      progress
      name
      requiredSkills {
        _id
        name
        isActiveForUser
      }
      dueDate
      duration
      responsible {
        _id
        displayName
      }
      units {
        _id
        name
      }
      createdBy {
        _id
        displayName
      }
      priority
      description
      status
      parentTaskId
      descendantCount
      isStub
      parent {
        _id
        name
      }
    }
  }
`;

export const QUERY_SUGGESTED_TASKS = gql`
  query SuggestedTasks(
    $userId: ID
    $userSkills: [updateSkill]
    $numberOfTasks: Int
  ) {
    suggestedTasks(
      userId: $userId
      userSkills: $userSkills
      numberOfTasks: $numberOfTasks
    ) {
      _id
      name
      dueDate
      duration
      requiredSkills {
        _id
        name
      }
      responsible {
        displayName
        _id
      }
      units {
        _id
        name
      }
      createdBy {
        _id
        displayName
      }
      priority
      description
      status
      parentTaskId
      descendantCount
      isStub
      parent {
        _id
        name
      }
    }
  }
`;

export const QUERY_TASKS = gql`
  query Tasks {
    tasks {
      _id
      createdBy {
        displayName
      }
      description
      dueDate
      duration
      name
      priority
      requiredSkills {
        name
        _id
      }
      responsible {
        displayName
        _id
      }
      units {
        _id
        name
      }
      status
      parentTaskId
      descendantCount
      isStub
      parent {
        _id
        name
      }
    }
  }
`;

export const QUERY_MEMBERS = gql`
  query Members {
    members {
      _id
      scoutRego
      displayName
      firstName
      lastName
      preferredName
      scoutName
      status
      gender
      dob
      section
      email
      phone
      taskAvailabity
      accountStatus
    }
  }
`;

export const QUERY_ME_TIME = gql`
  query MeTime {
    me {
      _id
      taskAvailabity
    }
  }
`;

export const QUERY_USER_SKILLS = gql`
  query PageSkills($userId: ID) {
    pageSkills(userId: $userId) {
      _id
      isActiveForUser
      name
      parentId
      scope
      groupId
      status
    }
  }
`;

export const QUERY_GROUP_SKILLS = gql`
  query GroupSkills($includeArchived: Boolean) {
    groupSkills(includeArchived: $includeArchived) {
      _id
      name
      parentId
      scope
      groupId
      status
      taskCount
      userCount
    }
  }
`;

export const QUERY_PLATFORM_SKILLS = gql`
  query PlatformSkills {
    platformSkills {
      _id
      name
      parentId
      scope
      status
      taskCount
      userCount
    }
  }
`;

export const QUERY_ADMIN_GROUP_SKILLS = gql`
  query AdminGroupSkills($includeArchived: Boolean) {
    adminGroupSkills(includeArchived: $includeArchived) {
      _id
      name
      parentId
      scope
      groupId
      group {
        _id
        name
      }
      status
      taskCount
      userCount
    }
  }
`;

export const QUERY_ME_TASKS = gql`
  query MeTasks {
    me {
      myTasks {
        _id
        description
        dueDate
        duration
        name
        priority
        status
        parentTaskId
        descendantCount
        isStub
        parent {
          _id
          name
        }
        units {
          _id
          name
        }
      }
    }
  }
`;

export const QUERY_ME_STATS = gql`
  query MyStats($userId: ID) {
    myStats(userId: $userId) {
      value
      name
    }
  }
`;

export const QUERY_MY_PERMISSIONS = gql`
  query MyPermissions {
    myPermissions {
      roles
      canManageTasks
      canManageEvents
      canManagePosts
      canManageMembers
      canManageGroupModules
      canViewAllUnitBuckets
      canReviewReports
      isPlatformAdmin
    }
  }
`;

export const QUERY_MY_GROUPS = gql`
  query MyGroups {
    myGroups {
      _id
      name
      slug
      status
      enabledModules {
        tasks
        events
        noticeBoard
        memberStats
        skills
      }
    }
    activeGroup {
      _id
      name
      slug
      status
      enabledModules {
        tasks
        events
        noticeBoard
        memberStats
        skills
      }
    }
  }
`;

export const QUERY_ADMIN_GROUPS = gql`
  query AdminGroups {
    adminGroups {
      _id
      name
      slug
      status
      memberCount
    }
  }
`;

export const QUERY_ORPHANED_USERS = gql`
  query OrphanedUsers {
    orphanedUsers {
      _id
      displayName
      firstName
      lastName
      email
      accountStatus
    }
  }
`;

export const QUERY_ADMIN_GROUP_MEMBERS = gql`
  query AdminGroupMembers($groupId: ID!) {
    adminGroupMembers(groupId: $groupId) {
      _id
      displayName
      firstName
      lastName
      email
      accountStatus
      role {
        _id
        name
      }
    }
  }
`;

export const QUERY_ROLES = gql`
  query Roles {
    roles {
      _id
      name
      isUniformed
    }
  }
`;

export const QUERY_UNITS = gql`
  query Units {
    units {
      _id
      name
      members {
        _id
        displayName
        firstName
        lastName
        preferredName
        scoutName
      }
    }
  }
`;

const UNIT_BUCKET_TASK_FIELDS = `
  progress
  _id
  description
  dueDate
  duration
  name
  priority
  requiredSkills {
    name
    _id
  }
  responsible {
    displayName
    _id
  }
  units {
    _id
    name
  }
  status
  parentTaskId
  descendantCount
  isStub
  parent {
    _id
    name
  }
`;

export const QUERY_UNIT_BUCKETS = gql`
  query UnitBuckets {
    unitBuckets {
      allocated
      total
      unit {
        _id
        name
      }
      tasks {
        ${UNIT_BUCKET_TASK_FIELDS}
      }
    }
  }
`;

export const QUERY_UNASSIGNED_TASKS = gql`
  query UnassignedTasks {
    unassignedTasks {
      ${UNIT_BUCKET_TASK_FIELDS}
    }
  }
`;

export const QUERY_SINGLE_MEMBER = gql`
  query SingleMember($userId: ID!) {
    singleMember(userId: $userId) {
      _id
      scoutRego
      displayName
      firstName
      lastName
      preferredName
      scoutName
      status
      gender
      dob
      section
      email
      phone
      taskAvailabity
      accountStatus
      role {
        _id
        name
      }
    }
  }
`;

const MY_WORK_TASK_FIELDS = `
  _id
  progress
  name
  description
  dueDate
  duration
  priority
  status
  completedAt
  origin
  parentTaskId
  isStub
  parent {
    _id
    name
  }
  group {
    _id
    name
    slug
  }
  requiredSkills {
    _id
    name
  }
`;

export const QUERY_MY_WORK = gql`
  query MyWork($includeCompleted: Boolean) {
    myTasks(includeCompleted: $includeCompleted) {
      ${MY_WORK_TASK_FIELDS}
    }
    myTaskStats {
      openCount
      availability
      overCapacity
      completedLast7Days
      completedLast30Days
      completedTotal
    }
  }
`;

/** Just enough to tell whether you have room for more tasks. */
export const QUERY_MY_CAPACITY = gql`
  query MyCapacity {
    myTaskStats {
      openCount
      availability
    }
  }
`;

export const QUERY_OPEN_TASKS_ALL_GROUPS = gql`
  query OpenTasksAllGroups($limit: Int, $groupSlug: String) {
    openTasksAllGroups(limit: $limit, groupSlug: $groupSlug) {
      ${MY_WORK_TASK_FIELDS}
    }
  }
`;

export const QUERY_CONTRIBUTIONS = gql`
  query Contributions($days: Int) {
    contributions(days: $days) {
      openAssigned
      completed
      availability
      lastCompletedAt
      user {
        _id
        displayName
        firstName
        lastName
      }
    }
  }
`;

export const QUERY_REPORT_PAGE = gql`
  query ReportPage($slug: String!) {
    reportPage(slug: $slug) {
      groupName
      slug
      publicReportsEnabled
      requireMemberReportApproval
      logoUrl
      tasksEnabled
      signedIn
      isMember
    }
  }
`;

export const QUERY_PENDING_REPORTS = gql`
  query PendingReports {
    pendingReports {
      _id
      kind
      title
      description
      location
      reporterName
      reporterContact
      assignToReporter
      status
      createdAt
      reporter {
        _id
        displayName
      }
    }
  }
`;

export const QUERY_GROUP_REPORT_SETTINGS = gql`
  query GroupReportSettings {
    activeGroup {
      _id
      name
      slug
      publicReportsEnabled
      requireMemberReportApproval
      logoUrl
    }
  }
`;

const APP_FEEDBACK_FIELDS = `
  _id
  kind
  title
  details
  pageUrl
  status
  adminNote
  createdAt
  updatedAt
  groupName
`;

export const QUERY_MY_APP_FEEDBACK = gql`
  query MyAppFeedback {
    myAppFeedback {
      ${APP_FEEDBACK_FIELDS}
    }
  }
`;

export const QUERY_ADMIN_APP_FEEDBACK = gql`
  query AdminAppFeedback($status: String) {
    adminAppFeedback(status: $status) {
      ${APP_FEEDBACK_FIELDS}
      userAgent
      user {
        _id
        displayName
        email
      }
    }
    adminAppFeedbackCounts {
      new
      planned
      done
      declined
    }
  }
`;

export const QUERY_ADMIN_APP_FEEDBACK_COUNTS = gql`
  query AdminAppFeedbackCounts {
    adminAppFeedbackCounts {
      new
    }
  }
`;

export const QUERY_TASK_PROGRESS_LOG = gql`
  query TaskProgressLog($taskId: ID!) {
    taskProgressLog(taskId: $taskId) {
      taskId
      progress
      canPost
      entries {
        _id
        note
        progress
        createdAt
        canDelete
        author {
          _id
          displayName
        }
      }
    }
  }
`;

export const QUERY_NOTIFICATIONS = gql`
  query Notifications($limit: Int) {
    notifications(limit: $limit) {
      unreadCount
      items {
        _id
        kind
        title
        body
        url
        groupName
        read
        createdAt
      }
    }
  }
`;

export const QUERY_NOTIFICATION_SETTINGS = gql`
  query NotificationSettings {
    notificationSettings {
      notifyAssigned
      notifyTaskActivity
      notifyUnitActivity
      pushAvailable
      vapidPublicKey
    }
  }
`;

export const QUERY_TASK_FOLLOW = gql`
  query TaskFollow($taskId: ID!) {
    taskFollow(taskId: $taskId) {
      taskId
      following
      reason
    }
  }
`;
