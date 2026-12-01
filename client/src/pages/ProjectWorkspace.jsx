import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, CalendarDays, Check, MessageCircle, Plus, Send, Users } from 'lucide-react'
import {
  createProjectApplication,
  createProjectComment,
  createProjectUpdate,
  deleteProjectComment,
  deleteProjectUpdate,
  getMyProjectApplication,
  getProjectApplications,
  getProjectActivity,
  getProjectById,
  getProjectComments,
  getProjectMentorRequests,
  getProjectMentorMatches,
  getProjectUpdates,
  moderateProjectComment,
  moderateProjectUpdate,
  reportProjectContent,
  requestProjectMentor,
  reviewProjectApplication,
  updateProjectSettings,
  updateProjectUpdate,
} from '../services/api'
import { useAuth } from '../context/AuthContext'
import { PageSpinner } from '../components/Spinner'
import { formatDate } from '../utils/helpers'
import toast from 'react-hot-toast'

const EMPTY_UPDATE = { type: 'update', title: '', body: '', status: 'in_progress', dueDate: '' }

const sameId = (value, id) => {
  const valueId = value && typeof value === 'object' && '_id' in value ? value._id : value
  return valueId?.toString() === id?.toString()
}

const statusLabels = {
  planned: 'Planned',
  in_progress: 'In progress',
  completed: 'Completed',
}

export default function ProjectWorkspace() {
  const { projectId } = useParams()
  const navigate = useNavigate()
  const { user, role } = useAuth()
  const [project, setProject] = useState(null)
  const [application, setApplication] = useState(null)
  const [applications, setApplications] = useState([])
  const [updates, setUpdates] = useState([])
  const [comments, setComments] = useState([])
  const [mentorMatches, setMentorMatches] = useState([])
  const [mentorRequests, setMentorRequests] = useState([])
  const [activity, setActivity] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [applicationMessage, setApplicationMessage] = useState('')
  const [updateForm, setUpdateForm] = useState(EMPTY_UPDATE)
  const [discussionBody, setDiscussionBody] = useState('')
  const [discussionKind, setDiscussionKind] = useState('question')
  const [replyDrafts, setReplyDrafts] = useState({})
  const [requestedRole, setRequestedRole] = useState('')
  const [mentorMessage, setMentorMessage] = useState('')
  const [selectedMentor, setSelectedMentor] = useState('')
  const [teamCapacity, setTeamCapacity] = useState(5)
  const [neededRolesInput, setNeededRolesInput] = useState('')
  const [applicationsOpen, setApplicationsOpen] = useState(true)
  const [projectHidden, setProjectHidden] = useState(false)
  const [showcaseForm, setShowcaseForm] = useState({ summary: '', outcomes: '', imageUrls: '', featured: false })

  const load = useCallback(async () => {
    try {
      const { data: projectData } = await getProjectById(projectId)
      setProject(projectData)
      setTeamCapacity(projectData.maxTeamMembers || 5)
      setNeededRolesInput((projectData.neededRoles || []).join(', '))
      setApplicationsOpen(projectData.applicationsOpen !== false)
      setProjectHidden(Boolean(projectData.hidden))
      setShowcaseForm({
        summary: projectData.showcase?.summary || '',
        outcomes: projectData.showcase?.outcomes || '',
        imageUrls: (projectData.showcase?.imageUrls || []).join('\n'),
        featured: Boolean(projectData.showcase?.featured),
      })

      const isOwner = sameId(projectData.createdBy, user?._id)
      const requests = [getProjectUpdates(projectId), getProjectComments(projectId), getProjectActivity(projectId)]
      const indexes = {}
      indexes.activity = 2

      if (role === 'student') {
        indexes.application = requests.push(getMyProjectApplication(projectId)) - 1
        indexes.mentors = requests.push(getProjectMentorMatches(projectId)) - 1
      }
      if (isOwner || role === 'admin') {
        indexes.applications = requests.push(getProjectApplications(projectId)) - 1
        indexes.mentorRequests = requests.push(getProjectMentorRequests(projectId)) - 1
      }

      const results = await Promise.all(requests)
      setUpdates(results[0].data)
      setComments(results[1].data)
      setActivity(results[indexes.activity].data)
      setApplication(indexes.application === undefined ? null : results[indexes.application].data)
      setMentorMatches(indexes.mentors === undefined ? [] : results[indexes.mentors].data)
      setApplications(indexes.applications === undefined ? [] : results[indexes.applications].data)
      setMentorRequests(indexes.mentorRequests === undefined ? [] : results[indexes.mentorRequests].data)
    } catch (error) {
      setProject(null)
      toast.error(error.response?.data?.message || 'Failed to load project workspace')
    } finally {
      setLoading(false)
    }
  }, [projectId, role, user])

  useEffect(() => {
    void Promise.resolve().then(load)
  }, [load])

  const isOwner = project && sameId(project.createdBy, user?._id)
  const isMember = project?.teamMembers?.some((member) => sameId(member, user?._id))
  const canManage = Boolean(isOwner || role === 'admin')
  const canContribute = Boolean(canManage || isMember)
  const projectBase = role === 'mentor' ? '/mentor/projects' : role === 'admin' ? '/admin/projects' : '/student/projects'

  const handleApplication = async (event) => {
    event.preventDefault()
    setSaving(true)
    try {
      const { data } = await createProjectApplication(projectId, { message: applicationMessage, requestedRole })
      setApplication(data.application)
      setApplicationMessage('')
      setRequestedRole('')
      toast.success('Join request sent')
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not send join request')
    } finally {
      setSaving(false)
    }
  }

  const handleSaveProjectSettings = async (event) => {
    event.preventDefault()
    setSaving(true)
    try {
      const { data } = await updateProjectSettings(projectId, {
        maxTeamMembers: Number(teamCapacity),
        neededRoles: neededRolesInput.split(',').map((roleName) => roleName.trim()).filter(Boolean),
        applicationsOpen,
        hidden: projectHidden,
        showcase: {
          ...showcaseForm,
          imageUrls: showcaseForm.imageUrls.split('\n').map((url) => url.trim()).filter(Boolean),
        },
      })
      setProject(data.project)
      toast.success('Project settings saved')
      await load()
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not save project settings')
    } finally {
      setSaving(false)
    }
  }

  const handleRequestMentor = async (event) => {
    event.preventDefault()
    if (!selectedMentor) return
    setSaving(true)
    try {
      await requestProjectMentor(projectId, { mentorId: selectedMentor, message: mentorMessage })
      setMentorMessage('')
      toast.success('Mentor invitation sent')
      await load()
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not invite mentor')
    } finally {
      setSaving(false)
    }
  }

  const handleReport = async (targetType, targetId) => {
    const reason = window.prompt('Briefly explain why this content should be reviewed:')
    if (!reason?.trim()) return
    try {
      await reportProjectContent(projectId, { targetType, targetId, reason })
      toast.success('Report sent to the moderation team')
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not submit report')
    }
  }

  const handleModerateUpdate = async (update) => {
    try {
      const { data } = await moderateProjectUpdate(projectId, update._id, { hidden: !update.hidden })
      setUpdates((items) => items.map((item) => item._id === update._id ? data.update : item))
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not moderate update')
    }
  }

  const handleModerateComment = async (comment) => {
    try {
      const { data } = await moderateProjectComment(projectId, comment._id, { hidden: !comment.hidden })
      setComments((items) => items.map((item) => item._id === comment._id ? data.comment : item))
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not moderate discussion post')
    }
  }

  const handleReviewApplication = async (applicationId, status) => {
    setSaving(true)
    try {
      await reviewProjectApplication(projectId, applicationId, { status })
      toast.success(`Application ${status.toLowerCase()}`)
      await load()
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not update application')
    } finally {
      setSaving(false)
    }
  }

  const handleCreateUpdate = async (event) => {
    event.preventDefault()
    setSaving(true)
    try {
      await createProjectUpdate(projectId, {
        ...updateForm,
        dueDate: updateForm.dueDate || undefined,
      })
      setUpdateForm(EMPTY_UPDATE)
      toast.success(updateForm.type === 'milestone' ? 'Milestone added' : 'Project update posted')
      await load()
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not save project update')
    } finally {
      setSaving(false)
    }
  }

  const handleUpdateStatus = async (update, status) => {
    try {
      await updateProjectUpdate(projectId, update._id, { status })
      setUpdates((items) => items.map((item) => item._id === update._id ? { ...item, status } : item))
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not update milestone')
    }
  }

  const handleAssignMilestone = async (update, assignee) => {
    try {
      const { data } = await updateProjectUpdate(projectId, update._id, { assignee: assignee || null })
      const assigneeInfo = [
        project.createdBy,
        ...(project.teamMembers || []),
      ].find((member) => sameId(member, data.update.assignee))
      setUpdates((items) => items.map((item) => item._id === update._id ? { ...item, assignee: assigneeInfo || null } : item))
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not assign milestone')
    }
  }

  const handleDeleteUpdate = async (update) => {
    if (!window.confirm(`Delete "${update.title}"?`)) return
    try {
      await deleteProjectUpdate(projectId, update._id)
      setUpdates((items) => items.filter((item) => item._id !== update._id))
      toast.success('Project update deleted')
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not delete project update')
    }
  }

  const handlePostComment = async (event, parentComment) => {
    event.preventDefault()
    const body = parentComment ? replyDrafts[parentComment._id] : discussionBody
    if (!body?.trim()) return
    setSaving(true)
    try {
      const { data } = await createProjectComment(projectId, {
        body,
        kind: parentComment ? 'comment' : discussionKind,
        parentComment: parentComment?._id,
      })
      setComments((items) => [...items, data.comment])
      if (parentComment) {
        setReplyDrafts((drafts) => ({ ...drafts, [parentComment._id]: '' }))
      } else {
        setDiscussionBody('')
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not post to the discussion')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteComment = async (comment) => {
    if (!window.confirm('Delete this discussion post and its replies?')) return
    try {
      await deleteProjectComment(projectId, comment._id)
      setComments((items) => items.filter((item) => item._id !== comment._id && !sameId(item.parentComment, comment._id)))
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not delete discussion post')
    }
  }

  if (loading) return <PageSpinner />
  if (!project) {
    return (
      <div className="card p-8 text-center">
        <p className="font-medium mb-3" style={{ color: 'var(--text)' }}>Project could not be found.</p>
        <button className="btn-secondary" onClick={() => navigate(-1)}>Go back</button>
      </div>
    )
  }

  const rootComments = comments.filter((comment) => !comment.parentComment)

  return (
    <div className="space-y-5 fade-in">
      <Link to={projectBase} className="inline-flex items-center gap-2 text-sm" style={{ color: 'var(--gold)' }}>
        <ArrowLeft size={15} /> Back to projects
      </Link>

      <section className="card p-5 md:p-7">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap gap-2 mb-2">
              <span className="badge badge-gold text-xs">{project.projectType || 'Individual'}</span>
              {project.category && <span className="badge text-xs" style={{ background: 'var(--surface2)', color: 'var(--muted)' }}>{project.category}</span>}
            </div>
            <h1 className="text-2xl font-bold" style={{ color: 'var(--text)' }}>{project.title}</h1>
            <p className="text-sm mt-2 whitespace-pre-wrap" style={{ color: 'var(--muted)' }}>{project.description}</p>
            <p className="text-xs mt-3" style={{ color: 'var(--muted2)' }}>Created by {project.createdBy?.name || 'Campus innovator'}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {project.githubUrl && <a className="btn-secondary text-sm" href={project.githubUrl} target="_blank" rel="noreferrer">GitHub</a>}
            {project.liveDemoUrl && <a className="btn-secondary text-sm" href={project.liveDemoUrl} target="_blank" rel="noreferrer">Live demo</a>}
            {!canManage && <button className="btn-secondary text-sm" onClick={() => handleReport('project', project._id)}>Report project</button>}
          </div>
        </div>
        {project.technologies?.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-4">
            {project.technologies.map((technology) => <span key={technology} className="badge badge-gold text-xs">{technology}</span>)}
          </div>
        )}
        {project.teamMembers?.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs" style={{ color: 'var(--muted)' }}>
            <Users size={14} style={{ color: 'var(--gold)' }} />
            {project.teamMembers.map((member) => member?.name).filter(Boolean).join(', ')}
          </div>
        )}
        {project.showcase?.summary && (
          <div className="mt-4 rounded-xl p-4" style={{ background: 'var(--surface2)' }}>
            <h2 className="font-semibold text-sm" style={{ color: 'var(--text)' }}>Project showcase</h2>
            <p className="text-sm mt-2 whitespace-pre-wrap" style={{ color: 'var(--muted)' }}>{project.showcase.summary}</p>
            {project.showcase.outcomes && <p className="text-sm mt-2 whitespace-pre-wrap" style={{ color: 'var(--muted)' }}>{project.showcase.outcomes}</p>}
            {project.showcase.imageUrls?.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-3">
                {project.showcase.imageUrls.map((url) => (
                  <img key={url} src={url} alt={`${project.title} showcase`} loading="lazy" className="rounded-lg w-full aspect-video object-cover" />
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {canManage && (
        <section className="card p-5">
          <h2 className="font-semibold mb-3" style={{ color: 'var(--text)' }}>Team, applications, and showcase settings</h2>
          <form onSubmit={handleSaveProjectSettings} className="space-y-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="label" htmlFor="teamCapacity">Team capacity (including owner)</label>
                <input id="teamCapacity" className="input" type="number" min={project.teamMembers?.length + 1} max="50" value={teamCapacity} onChange={(event) => setTeamCapacity(event.target.value)} />
              </div>
              <div>
                <label className="label" htmlFor="neededRoles">Needed roles (comma-separated)</label>
                <input id="neededRoles" className="input" value={neededRolesInput} onChange={(event) => setNeededRolesInput(event.target.value)} placeholder="Frontend, UX, Data" />
              </div>
            </div>
            <div className="flex flex-wrap gap-4 text-sm" style={{ color: 'var(--muted)' }}>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={applicationsOpen} onChange={(event) => setApplicationsOpen(event.target.checked)} />
                Accept team applications
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={projectHidden} onChange={(event) => setProjectHidden(event.target.checked)} />
                Hide project from discovery
              </label>
            </div>
            <div className="border-t pt-3 space-y-3" style={{ borderColor: 'var(--border)' }}>
              <h3 className="text-sm font-medium" style={{ color: 'var(--text)' }}>Showcase</h3>
              <textarea className="input min-h-[70px] resize-y" maxLength={1500} value={showcaseForm.summary} onChange={(event) => setShowcaseForm({ ...showcaseForm, summary: event.target.value })} placeholder="Short public summary of the project" />
              <textarea className="input min-h-[70px] resize-y" maxLength={2000} value={showcaseForm.outcomes} onChange={(event) => setShowcaseForm({ ...showcaseForm, outcomes: event.target.value })} placeholder="Results, learnings, or outcomes" />
              <textarea className="input min-h-[65px] resize-y" value={showcaseForm.imageUrls} onChange={(event) => setShowcaseForm({ ...showcaseForm, imageUrls: event.target.value })} placeholder="Showcase image URLs (one per line, up to 10)" />
              <label className="flex items-center gap-2 text-sm" style={{ color: 'var(--muted)' }}>
                <input type="checkbox" checked={showcaseForm.featured} onChange={(event) => setShowcaseForm({ ...showcaseForm, featured: event.target.checked })} />
                Feature in project showcase
              </label>
            </div>
            <div className="flex justify-end">
              <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save settings'}</button>
            </div>
          </form>
        </section>
      )}

      {project.projectType === 'Group' && role === 'student' && !isOwner && !isMember && (
        <section className="card p-5">
          <h2 className="font-semibold" style={{ color: 'var(--text)' }}>Join this team</h2>
          {application?.status === 'Pending' ? (
            <p className="text-sm mt-2" style={{ color: 'var(--muted)' }}>Your join request is awaiting the project owner’s review.</p>
          ) : application?.status === 'Approved' ? (
            <p className="text-sm mt-2 text-green-400">Your request was approved. You are a project member.</p>
          ) : (
            <form onSubmit={handleApplication} className="space-y-3 mt-3">
              {!project.applicationsOpen && (
                <p className="text-sm text-amber-400">This project has paused new applications.</p>
              )}
              {application?.status === 'Declined' && (
                <p className="text-sm text-amber-400">Your previous request was declined. You can send a new request.</p>
              )}
              <label className="label" htmlFor="applicationMessage">Tell the owner how you’d like to contribute (optional)</label>
              {project.neededRoles?.length > 0 && (
                <select className="input" value={requestedRole} onChange={(event) => setRequestedRole(event.target.value)} aria-label="Requested team role">
                  <option value="">Select a role (optional)</option>
                  {project.neededRoles.map((neededRole) => <option key={neededRole} value={neededRole}>{neededRole}</option>)}
                </select>
              )}
              <textarea
                id="applicationMessage"
                className="input min-h-[80px] resize-y"
                maxLength={1000}
                value={applicationMessage}
                onChange={(event) => setApplicationMessage(event.target.value)}
                placeholder="Share relevant skills, interests, or experience"
              />
              <button type="submit" className="btn-primary" disabled={saving || !project.applicationsOpen}>
                <Send size={14} /> {saving ? 'Sending…' : 'Request to join'}
              </button>
            </form>
          )}
        </section>
      )}

      {canManage && project.projectType === 'Group' && (
        <section className="card p-5">
          <h2 className="font-semibold mb-3" style={{ color: 'var(--text)' }}>Team applications</h2>
          {applications.length === 0 ? (
            <p className="text-sm" style={{ color: 'var(--muted)' }}>No applications yet.</p>
          ) : (
            <div className="space-y-3">
              {applications.map((item) => (
                <div key={item._id} className="rounded-xl p-3 flex flex-col sm:flex-row sm:items-center gap-3" style={{ background: 'var(--surface2)' }}>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium" style={{ color: 'var(--text)' }}>{item.applicant?.name || 'Student'}</p>
                    <p className="text-xs mt-1 whitespace-pre-wrap" style={{ color: 'var(--muted)' }}>{item.message || 'No note included.'}</p>
                    {item.requestedRole && <p className="text-xs mt-1" style={{ color: 'var(--gold)' }}>Requested role: {item.requestedRole}</p>}
                    {item.applicant?.skills?.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-2">
                        {item.applicant.skills.slice(0, 5).map((skill) => <span key={skill} className="badge badge-gold text-xs">{skill}</span>)}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="badge text-xs" style={{ background: 'var(--bg)', color: 'var(--muted)' }}>{item.status}</span>
                    {item.status === 'Pending' && (
                      <>
                        <button className="btn-primary text-xs" disabled={saving} onClick={() => handleReviewApplication(item._id, 'Approved')}>
                          <Check size={13} /> Approve
                        </button>
                        <button className="btn-secondary text-xs" disabled={saving} onClick={() => handleReviewApplication(item._id, 'Declined')}>Decline</button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <div className="grid xl:grid-cols-[minmax(0,1.4fr)_minmax(300px,0.8fr)] gap-5">
        <section className="card p-5">
          <div className="flex items-center gap-2 mb-4">
            <CalendarDays size={17} style={{ color: 'var(--gold)' }} />
            <h2 className="font-semibold" style={{ color: 'var(--text)' }}>Updates and milestones</h2>
          </div>

          {canContribute && (
            <form onSubmit={handleCreateUpdate} className="space-y-3 mb-5 p-4 rounded-xl" style={{ background: 'var(--surface2)' }}>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="label" htmlFor="updateType">Post type</label>
                  <select
                    id="updateType"
                    className="input"
                    value={updateForm.type}
                    onChange={(event) => setUpdateForm({
                      ...updateForm,
                      type: event.target.value,
                      status: event.target.value === 'milestone' ? 'planned' : 'in_progress',
                    })}
                  >
                    <option value="update">Progress update</option>
                    <option value="milestone">Milestone / task</option>
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="updateDueDate">Deadline (optional)</label>
                  <input id="updateDueDate" type="date" className="input" value={updateForm.dueDate} onChange={(event) => setUpdateForm({ ...updateForm, dueDate: event.target.value })} />
                </div>
              </div>
              {updateForm.type === 'milestone' && (
                <div>
                  <label className="label" htmlFor="milestoneAssignee">Assign to (optional)</label>
                  <select id="milestoneAssignee" className="input" value={updateForm.assignee || ''} onChange={(event) => setUpdateForm({ ...updateForm, assignee: event.target.value })}>
                    <option value="">Unassigned</option>
                    <option value={project.createdBy?._id}>{project.createdBy?.name} (owner)</option>
                    {project.teamMembers?.map((member) => <option key={member._id} value={member._id}>{member.name}</option>)}
                  </select>
                </div>
              )}
              <input className="input" value={updateForm.title} onChange={(event) => setUpdateForm({ ...updateForm, title: event.target.value })} placeholder={updateForm.type === 'milestone' ? 'Milestone title' : 'Update title'} maxLength={120} required />
              <textarea className="input min-h-[80px] resize-y" value={updateForm.body} onChange={(event) => setUpdateForm({ ...updateForm, body: event.target.value })} placeholder="Details" maxLength={5000} required />
              <div className="flex justify-end">
                <button type="submit" className="btn-primary" disabled={saving}><Plus size={14} /> Add {updateForm.type === 'milestone' ? 'milestone' : 'update'}</button>
              </div>
            </form>
          )}

          {updates.length === 0 ? (
            <p className="text-sm py-4" style={{ color: 'var(--muted)' }}>No updates or milestones have been posted.</p>
          ) : (
            <div className="space-y-3">
              {updates.map((update) => (
                <article key={update._id} className="p-4 rounded-xl" style={{ background: 'var(--surface2)' }}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="badge badge-gold text-xs">{update.type === 'milestone' ? 'Milestone' : 'Update'}</span>
                        <h3 className="font-medium text-sm" style={{ color: 'var(--text)' }}>{update.title}</h3>
                      </div>
                      <p className="text-xs mt-2 whitespace-pre-wrap" style={{ color: 'var(--muted)' }}>{update.body}</p>
                      {update.assignee && <p className="text-xs mt-1" style={{ color: 'var(--gold)' }}>Assigned to {update.assignee.name}</p>}
                      <p className="text-xs mt-2" style={{ color: 'var(--muted2)' }}>
                        {update.author?.name || 'Project member'} · {formatDate(update.createdAt)}
                        {update.dueDate ? ` · Due ${formatDate(update.dueDate)}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="badge text-xs" style={{ background: 'var(--bg)', color: 'var(--muted)' }}>{statusLabels[update.status]}</span>
                      {canContribute && update.type === 'milestone' && (
                        <div className="flex flex-col gap-1">
                          <select
                            className="input py-1 text-xs w-auto"
                            aria-label={`Update status for ${update.title}`}
                            value={update.status}
                            onChange={(event) => handleUpdateStatus(update, event.target.value)}
                          >
                            {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                          </select>
                          <select
                            className="input py-1 text-xs w-auto"
                            aria-label={`Assign ${update.title}`}
                            value={update.assignee?._id || ''}
                            onChange={(event) => handleAssignMilestone(update, event.target.value)}
                          >
                            <option value="">Unassigned</option>
                            <option value={project.createdBy?._id}>{project.createdBy?.name} (owner)</option>
                            {project.teamMembers?.map((member) => <option key={member._id} value={member._id}>{member.name}</option>)}
                          </select>
                        </div>
                      )}
                      {canContribute && (
                        <button className="text-xs text-red-400" onClick={() => handleDeleteUpdate(update)} aria-label={`Delete ${update.title}`}>Delete</button>
                      )}
                      {canManage && (
                        <button className="text-xs" style={{ color: 'var(--muted)' }} onClick={() => handleModerateUpdate(update)}>{update.hidden ? 'Restore' : 'Hide'}</button>
                      )}
                      {!canManage && role !== 'admin' && (
                        <button className="text-xs" style={{ color: 'var(--muted)' }} onClick={() => handleReport('update', update._id)}>Report</button>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <div className="space-y-5">
          {role === 'student' && (
            <section className="card p-5">
              <h2 className="font-semibold mb-3" style={{ color: 'var(--text)' }}>Mentor recommendations</h2>
              {mentorMatches.length === 0 ? (
                <p className="text-sm" style={{ color: 'var(--muted)' }}>No close matches yet. Add skills and interests to your profile to improve recommendations.</p>
              ) : (
                <div className="space-y-3">
                  {mentorMatches.map(({ mentor, matchingProjectSkills, matchingStudentGoals }) => (
                    <div key={mentor._id} className="p-3 rounded-xl" style={{ background: 'var(--surface2)' }}>
                      <p className="font-medium text-sm" style={{ color: 'var(--text)' }}>{mentor.name}</p>
                      <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>{mentor.company || 'Mentor'}{mentor.experience ? ` · ${mentor.experience} yrs experience` : ''}</p>
                      <div className="flex flex-wrap gap-1 mt-2">
                        {[...new Set([...matchingProjectSkills, ...matchingStudentGoals])].map((skill) => <span key={skill} className="badge badge-gold text-xs">{skill}</span>)}
                      </div>
                    </div>
                  ))}
                  <Link to="/student/mentors" className="btn-secondary text-sm inline-flex">Browse all mentors</Link>
                </div>
              )}
              {canManage && mentorMatches.length > 0 && (
                <form onSubmit={handleRequestMentor} className="space-y-2 mt-4 pt-4 border-t" style={{ borderColor: 'var(--border)' }}>
                  <label className="label" htmlFor="mentorInvite">Invite a recommended mentor</label>
                  <select id="mentorInvite" className="input" value={selectedMentor} onChange={(event) => setSelectedMentor(event.target.value)} required>
                    <option value="">Select mentor</option>
                    {mentorMatches.map(({ mentor }) => <option key={mentor._id} value={mentor._id}>{mentor.name}</option>)}
                  </select>
                  <textarea className="input min-h-[65px] resize-y" value={mentorMessage} onChange={(event) => setMentorMessage(event.target.value)} placeholder="What advice would help this project?" maxLength={1000} required />
                  <button type="submit" className="btn-primary text-sm" disabled={saving}>Invite mentor</button>
                </form>
              )}
              {canManage && mentorRequests.length > 0 && (
                <div className="space-y-2 mt-4">
                  <h3 className="text-sm font-medium" style={{ color: 'var(--text)' }}>Mentor invitations</h3>
                  {mentorRequests.map((request) => (
                    <p key={request._id} className="text-xs" style={{ color: 'var(--muted)' }}>
                      {request.mentor?.name}: {request.status}
                    </p>
                  ))}
                </div>
              )}
            </section>
          )}

          <section className="card p-5">
            <h2 className="font-semibold mb-3" style={{ color: 'var(--text)' }}>Project activity</h2>
            {activity.length === 0 ? (
              <p className="text-sm" style={{ color: 'var(--muted)' }}>Activity will appear here as the team collaborates.</p>
            ) : (
              <div className="space-y-3">
                {activity.slice(0, 12).map((item) => (
                  <div key={item._id} className="border-l-2 pl-3" style={{ borderColor: 'var(--gold)' }}>
                    <p className="text-xs" style={{ color: 'var(--text)' }}>{item.message}</p>
                    <p className="text-xs mt-1" style={{ color: 'var(--muted2)' }}>
                      {item.actor?.name || 'Campus Hub'} · {formatDate(item.createdAt)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="card p-5">
            <div className="flex items-center gap-2 mb-3">
              <MessageCircle size={17} style={{ color: 'var(--gold)' }} />
              <h2 className="font-semibold" style={{ color: 'var(--text)' }}>Project discussion</h2>
            </div>

            {['student', 'mentor'].includes(role) && (
              <form onSubmit={handlePostComment} className="space-y-2 mb-4">
                <select className="input" value={discussionKind} onChange={(event) => setDiscussionKind(event.target.value)} aria-label="Post type">
                  <option value="question">Ask a question</option>
                  <option value="comment">Add a comment</option>
                </select>
                <textarea className="input min-h-[72px] resize-y" value={discussionBody} onChange={(event) => setDiscussionBody(event.target.value)} placeholder="Share a question or comment…" maxLength={3000} required />
                <div className="flex justify-end">
                  <button type="submit" className="btn-primary text-sm" disabled={saving}><Send size={13} /> Post</button>
                </div>
              </form>
            )}

            {rootComments.length === 0 ? (
              <p className="text-sm py-2" style={{ color: 'var(--muted)' }}>No discussion yet.</p>
            ) : (
              <div className="space-y-3">
                {rootComments.map((comment) => {
                  const replies = comments.filter((item) => sameId(item.parentComment, comment._id))
                  const canDelete = role === 'admin' || isOwner || sameId(comment.author, user?._id)
                  return (
                    <article key={comment._id} className="p-3 rounded-xl" style={{ background: 'var(--surface2)' }}>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-xs" style={{ color: 'var(--text)' }}>{comment.author?.name || 'Community member'}</span>
                            <span className="badge text-xs" style={{ background: 'var(--bg)', color: 'var(--muted)' }}>{comment.kind === 'question' ? 'Question' : 'Comment'}</span>
                          </div>
                          <p className="text-xs mt-2 whitespace-pre-wrap" style={{ color: 'var(--muted)' }}>{comment.body}</p>
                        </div>
                        {canDelete && <button className="text-xs text-red-400 shrink-0" onClick={() => handleDeleteComment(comment)}>Delete</button>}
                        {canManage && <button className="text-xs shrink-0" style={{ color: 'var(--muted)' }} onClick={() => handleModerateComment(comment)}>{comment.hidden ? 'Restore' : 'Hide'}</button>}
                        {!canManage && role !== 'admin' && <button className="text-xs shrink-0" style={{ color: 'var(--muted)' }} onClick={() => handleReport('comment', comment._id)}>Report</button>}
                      </div>
                      <p className="text-xs mt-2" style={{ color: 'var(--muted2)' }}>{formatDate(comment.createdAt)}</p>

                      {replies.map((reply) => (
                        <div key={reply._id} className="ml-3 mt-3 pl-3 border-l border-yellow-700/40">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-xs font-medium" style={{ color: 'var(--text)' }}>{reply.author?.name || 'Community member'}</p>
                              <p className="text-xs mt-1 whitespace-pre-wrap" style={{ color: 'var(--muted)' }}>{reply.body}</p>
                            </div>
                            {(role === 'admin' || isOwner || sameId(reply.author, user?._id)) && (
                              <button className="text-xs text-red-400 shrink-0" onClick={() => handleDeleteComment(reply)}>Delete</button>
                            )}
                            {!canManage && role !== 'admin' && (
                              <button className="text-xs shrink-0" style={{ color: 'var(--muted)' }} onClick={() => handleReport('comment', reply._id)}>Report</button>
                            )}
                          </div>
                        </div>
                      ))}

                      {['student', 'mentor'].includes(role) && (
                        <form onSubmit={(event) => handlePostComment(event, comment)} className="flex gap-2 mt-3">
                          <input
                            className="input text-xs"
                            value={replyDrafts[comment._id] || ''}
                            onChange={(event) => setReplyDrafts({ ...replyDrafts, [comment._id]: event.target.value })}
                            placeholder="Write a reply"
                            maxLength={3000}
                            aria-label={`Reply to ${comment.author?.name || 'discussion post'}`}
                            required
                          />
                          <button type="submit" className="btn-secondary text-xs shrink-0" disabled={saving}>Reply</button>
                        </form>
                      )}
                    </article>
                  )
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
