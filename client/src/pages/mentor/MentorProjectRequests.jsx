import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { FolderOpen, UserPlus } from 'lucide-react'
import { getProjectMentorRequests, respondToProjectMentorRequest } from '../../services/api'
import { PageSpinner } from '../../components/Spinner'
import { formatDate } from '../../utils/helpers'
import toast from 'react-hot-toast'

export default function MentorProjectRequests() {
  const [requests, setRequests] = useState([])
  const [loading, setLoading] = useState(true)
  const [updating, setUpdating] = useState(null)

  const load = () => {
    getProjectMentorRequests()
      .then(({ data }) => setRequests(data))
      .catch((error) => toast.error(error.response?.data?.message || 'Failed to load project invitations'))
      .finally(() => setLoading(false))
  }

  useEffect(() => { load() }, [])

  const respond = async (request, status) => {
    setUpdating(request._id)
    try {
      await respondToProjectMentorRequest(request._id, { status })
      toast.success(`Invitation ${status.toLowerCase()}`)
      load()
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not respond to invitation')
    } finally {
      setUpdating(null)
    }
  }

  if (loading) return <PageSpinner />

  return (
    <div className="space-y-5 fade-in">
      <div className="page-header">
        <h1 className="text-xl font-bold gold-gradient-text">Project mentorship invitations</h1>
        <p className="text-sm mt-0.5" style={{ color: 'var(--muted)' }}>Review student teams asking for your guidance.</p>
      </div>
      {requests.length === 0 ? (
        <div className="card p-10 text-center">
          <UserPlus size={40} className="mx-auto mb-3" style={{ color: 'var(--gold)' }} />
          <p style={{ color: 'var(--muted)' }}>No project invitations yet.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {requests.map((request) => (
            <article key={request._id} className="card p-5 flex flex-col md:flex-row md:items-center gap-4">
              <FolderOpen size={22} style={{ color: 'var(--gold)' }} />
              <div className="flex-1 min-w-0">
                <h2 className="font-semibold" style={{ color: 'var(--text)' }}>{request.project?.title || 'Project'}</h2>
                <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
                  Requested by {request.requestedBy?.name || 'Student'} · {formatDate(request.createdAt)}
                </p>
                <p className="text-sm mt-2 whitespace-pre-wrap" style={{ color: 'var(--muted)' }}>{request.message}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {request.project?._id && <Link className="btn-secondary text-sm" to={`/mentor/projects/${request.project._id}`}>View project</Link>}
                <span className="badge text-xs" style={{ background: 'var(--surface2)', color: 'var(--muted)' }}>{request.status}</span>
                {request.status === 'Pending' && (
                  <>
                    <button className="btn-primary text-sm" disabled={updating === request._id} onClick={() => respond(request, 'Accepted')}>Accept</button>
                    <button className="btn-secondary text-sm" disabled={updating === request._id} onClick={() => respond(request, 'Declined')}>Decline</button>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
