import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { FolderOpen, Users, Search } from 'lucide-react'
import { getFeaturedProjects, getGroupProjects } from '../../services/api'
import { useAuth } from '../../context/AuthContext'
import { PageSpinner } from '../../components/Spinner'
import toast from 'react-hot-toast'

const applicationLabel = {
  Pending: 'Request pending',
  Approved: 'You are a member',
  Declined: 'Request declined',
}

export default function ProjectDiscovery() {
  const { user } = useAuth()
  const [projects, setProjects] = useState([])
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [technology, setTechnology] = useState('')
  const [neededRole, setNeededRole] = useState('')
  const [openOnly, setOpenOnly] = useState(false)
  const [hasSpots, setHasSpots] = useState(false)
  const [featured, setFeatured] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([getGroupProjects(), getFeaturedProjects()])
      .then(([groups, showcases]) => {
        setProjects(groups.data)
        setFeatured(showcases.data)
      })
      .catch((error) => toast.error(error.response?.data?.message || 'Failed to load group projects'))
      .finally(() => setLoading(false))
  }, [])

  const categories = [...new Set(projects.map((project) => project.category).filter(Boolean))]
  const technologies = [...new Set(projects.flatMap((project) => project.technologies || []))]
  const roles = [...new Set(projects.flatMap((project) => project.neededRoles || []))]
  const filteredProjects = projects.filter((project) => {
    const query = search.trim().toLowerCase()
    const matchesSearch = !query || [
      project.title,
      project.description,
      project.category,
      ...(project.technologies || []),
      ...(project.neededRoles || []),
    ].some((value) => value?.toLowerCase().includes(query))
    return matchesSearch &&
      (!category || project.category === category) &&
      (!technology || project.technologies?.includes(technology)) &&
      (!neededRole || project.neededRoles?.includes(neededRole)) &&
      (!openOnly || project.applicationsOpen) &&
      (!hasSpots || project.spotsRemaining > 0)
  })

  if (loading) return <PageSpinner />

  return (
    <div className="space-y-5 fade-in">
      <div className="page-header">
        <h1 className="text-xl font-bold gold-gradient-text">Discover Group Projects</h1>
        <p className="text-sm mt-0.5" style={{ color: 'var(--muted)' }}>
          Find a team, explore its work, and request to contribute.
        </p>
      </div>

      <div className="relative max-w-lg">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--muted2)' }} />
        <input
          className="input pl-9"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search projects, categories, or technologies"
          aria-label="Search group projects"
        />
      </div>

      {featured.length > 0 && (
        <section className="space-y-3">
          <div className="page-header">
            <h2 className="text-lg font-semibold" style={{ color: 'var(--text)' }}>Project showcase</h2>
            <p className="text-xs" style={{ color: 'var(--muted)' }}>Featured work shared by project teams.</p>
          </div>
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {featured.map((project) => (
              <Link key={project._id} to={`/student/projects/${project._id}`} className="card p-4 block">
                <span className="badge badge-gold text-xs">Featured · {project.projectType}</span>
                <h3 className="font-semibold mt-2" style={{ color: 'var(--text)' }}>{project.title}</h3>
                <p className="text-xs mt-1 line-clamp-2" style={{ color: 'var(--muted)' }}>
                  {project.showcase?.summary || project.description}
                </p>
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
        <select className="input" value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Filter by category">
          <option value="">All categories</option>
          {categories.map((value) => <option key={value} value={value}>{value}</option>)}
        </select>
        <select className="input" value={technology} onChange={(event) => setTechnology(event.target.value)} aria-label="Filter by technology">
          <option value="">All technologies</option>
          {technologies.map((value) => <option key={value} value={value}>{value}</option>)}
        </select>
        <select className="input" value={neededRole} onChange={(event) => setNeededRole(event.target.value)} aria-label="Filter by needed role">
          <option value="">All needed roles</option>
          {roles.map((value) => <option key={value} value={value}>{value}</option>)}
        </select>
        <label className="flex items-center gap-2 text-xs p-2" style={{ color: 'var(--muted)' }}>
          <input type="checkbox" checked={openOnly} onChange={(event) => setOpenOnly(event.target.checked)} />
          Accepting requests
        </label>
        <label className="flex items-center gap-2 text-xs p-2" style={{ color: 'var(--muted)' }}>
          <input type="checkbox" checked={hasSpots} onChange={(event) => setHasSpots(event.target.checked)} />
          Has team spots
        </label>
      </div>

      {filteredProjects.length === 0 ? (
        <div className="card p-10 text-center">
          <FolderOpen size={42} className="mx-auto mb-3" style={{ color: 'var(--gold)' }} />
          <p className="font-medium" style={{ color: 'var(--text)' }}>
            {projects.length ? 'No matching projects' : 'No group projects available yet'}
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredProjects.map((project) => {
            const isOwner = project.createdBy?._id === user?._id
            const status = project.applicationStatus
            return (
              <article key={project._id} className="card p-5 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-semibold" style={{ color: 'var(--text)' }}>{project.title}</h2>
                    <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
                      by {project.createdBy?.name || 'Campus innovator'}
                    </p>
                  </div>
                  <span className="badge badge-gold text-xs shrink-0">Group</span>
                </div>

                <p className="text-sm line-clamp-3" style={{ color: 'var(--muted)' }}>
                  {project.description}
                </p>

                {project.technologies?.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {project.technologies.slice(0, 4).map((technology) => (
                      <span key={technology} className="badge badge-gold text-xs">{technology}</span>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-2 text-xs mt-auto" style={{ color: 'var(--muted)' }}>
                  <Users size={14} style={{ color: 'var(--gold)' }} />
                  {project.teamMembers?.length || 0} team member{project.teamMembers?.length === 1 ? '' : 's'}
                  {project.category && <span className="ml-auto">{project.category}</span>}
                </div>
                <p className="text-xs" style={{ color: 'var(--muted)' }}>
                  Capacity: {project.teamMembers?.length + 1}/{project.maxTeamMembers} · {project.spotsRemaining} spot{project.spotsRemaining === 1 ? '' : 's'} left
                </p>
                {project.neededRoles?.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {project.neededRoles.map((role) => <span key={role} className="badge text-xs" style={{ background: 'var(--surface2)', color: 'var(--muted)' }}>Seeking {role}</span>)}
                  </div>
                )}

                <div className="flex items-center justify-between gap-3 pt-3" style={{ borderTop: '1px solid var(--border)' }}>
                  {status && !isOwner ? (
                    <span className="badge text-xs" style={{ background: 'var(--surface2)', color: 'var(--muted)' }}>
                      {applicationLabel[status] || status}
                    </span>
                  ) : <span />}
                  <Link
                    className="btn-primary text-sm"
                    to={`/student/projects/${project._id}`}
                  >
                    {isOwner ? 'Manage project' : status === 'Approved' ? 'Open workspace' : 'View and request'}
                  </Link>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
