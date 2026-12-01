import { useEffect, useState } from 'react'
import { Flag } from 'lucide-react'
import { Link } from 'react-router-dom'
import { getProjectReports, reviewProjectReport } from '../../services/api'
import { PageSpinner } from '../../components/Spinner'
import { formatDate } from '../../utils/helpers'
import toast from 'react-hot-toast'

export default function AdminProjectReports() {
  const [reports, setReports] = useState([])
  const [loading, setLoading] = useState(true)
  const [reviewing, setReviewing] = useState(null)

  const load = () => {
    getProjectReports()
      .then(({ data }) => setReports(data))
      .catch((error) => toast.error(error.response?.data?.message || 'Failed to load reports'))
      .finally(() => setLoading(false))
  }
  useEffect(() => { load() }, [])

  const review = async (report, hideContent) => {
    setReviewing(report._id)
    try {
      await reviewProjectReport(report._id, {
        status: hideContent ? 'Resolved' : 'Dismissed',
        hideContent,
      })
      toast.success(hideContent ? 'Content hidden and report resolved' : 'Report dismissed')
      setReports((items) => items.filter((item) => item._id !== report._id))
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not review report')
    } finally {
      setReviewing(null)
    }
  }

  if (loading) return <PageSpinner />

  return (
    <div className="space-y-5 fade-in">
      <div className="page-header">
        <h1 className="text-xl font-bold gold-gradient-text">Project content reports</h1>
        <p className="text-sm mt-0.5" style={{ color: 'var(--muted)' }}>{reports.length} open reports</p>
      </div>
      {reports.length === 0 ? (
        <div className="card p-10 text-center">
          <Flag size={40} className="mx-auto mb-3" style={{ color: 'var(--gold)' }} />
          <p style={{ color: 'var(--muted)' }}>No open reports.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {reports.map((report) => (
            <article key={report._id} className="card p-5 flex flex-col md:flex-row md:items-center gap-4">
              <div className="flex-1">
                <p className="font-semibold" style={{ color: 'var(--text)' }}>
                  {report.targetType} reported in {report.project?.title || 'project'}
                </p>
                <p className="text-sm mt-1" style={{ color: 'var(--muted)' }}>{report.reason}</p>
                <p className="text-xs mt-2" style={{ color: 'var(--muted2)' }}>
                  Reported by {report.reporter?.name || 'User'} · {formatDate(report.createdAt)}
                </p>
              </div>
              {report.project?._id && <Link to={`/admin/projects/${report.project._id}`} className="btn-secondary text-sm">Review content</Link>}
              <div className="flex gap-2">
                <button className="btn-primary text-sm" disabled={reviewing === report._id} onClick={() => review(report, true)}>Hide & resolve</button>
                <button className="btn-secondary text-sm" disabled={reviewing === report._id} onClick={() => review(report, false)}>Dismiss</button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
