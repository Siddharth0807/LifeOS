import { useCallback, useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckSquare,
  Pencil,
  Plus,
  Repeat,
  Search,
  Trash2,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { requireSupabase } from '../lib/supabase'
import { formatDateKey, getTodayKey, isOverdueDate } from '../lib/date'
import { fetchTasks, toggleTaskComplete } from '../lib/queries'
import { GlassCard } from '../components/ui/GlassCard'
import { Button } from '../components/ui/Button'
import { Field, Input, Select, Textarea } from '../components/ui/FormControls'
import { ConfirmDialog, Modal } from '../components/ui/Modal'
import {
  Badge,
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  StatCard,
} from '../components/ui/Feedback'
import { useToast } from '../components/ui/Toast'
import { cn } from '../lib/cn'
import type { Task } from '../types/database'

const taskSchema = z.object({
  title: z.string().trim().min(1, 'Task title is required').max(140, 'Max 140 characters'),
  description: z.string().max(600, 'Max 600 characters').optional(),
  due_date: z.string().optional(),
  priority: z.enum(['low', 'medium', 'high']),
  category: z.string().trim().min(1, 'Category required').max(40),
  recurrence_rule: z.enum(['none', 'daily', 'weekly', 'monthly']),
})

type TaskFormValues = z.infer<typeof taskSchema>

const CATEGORIES = ['Personal', 'Study', 'Fitness', 'Work', 'Health', 'Finance']

export function PlannerPage() {
  const { user, timezone } = useAuth()
  const toast = useToast()
  const todayKey = getTodayKey(timezone)

  const [tasks, setTasks] = useState<Task[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<'all' | 'pending' | 'completed' | 'overdue'>('pending')
  const [search, setSearch] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Task | null>(null)
  const [deleting, setDeleting] = useState<Task | null>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<TaskFormValues>({
    resolver: zodResolver(taskSchema),
    defaultValues: {
      title: '',
      description: '',
      due_date: todayKey,
      priority: 'medium',
      category: 'Personal',
      recurrence_rule: 'none',
    },
  })

  const loadData = useCallback(async () => {
    if (!user) return
    setLoading(true)
    setError(null)
    try {
      setTasks(await fetchTasks(user.id))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load tasks.')
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const openCreate = () => {
    setEditing(null)
    reset({
      title: '',
      description: '',
      due_date: todayKey,
      priority: 'medium',
      category: 'Personal',
      recurrence_rule: 'none',
    })
    setModalOpen(true)
  }

  const openEdit = (task: Task) => {
    setEditing(task)
    reset({
      title: task.title,
      description: task.description ?? '',
      due_date: task.due_date ?? '',
      priority: task.priority,
      category: task.category,
      recurrence_rule: task.recurrence_rule,
    })
    setModalOpen(true)
  }

  const onSubmit = async (values: TaskFormValues) => {
    if (!user) return
    try {
      const db = requireSupabase()
      const payload = {
        title: values.title,
        description: values.description?.trim() || null,
        due_date: values.due_date || null,
        priority: values.priority,
        category: values.category,
        is_recurring: values.recurrence_rule !== 'none',
        recurrence_rule: values.recurrence_rule,
      }
      if (editing) {
        const { error: err } = await db
          .from('tasks')
          .update(payload)
          .eq('id', editing.id)
          .eq('user_id', user.id)
        if (err) throw new Error(err.message)
        toast.success('Task updated')
      } else {
        const { error: err } = await db
          .from('tasks')
          .insert({ ...payload, user_id: user.id, status: 'pending' })
        if (err) throw new Error(err.message)
        toast.success('Task created')
      }
      setModalOpen(false)
      await loadData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save task')
    }
  }

  const handleToggle = async (task: Task) => {
    try {
      await toggleTaskComplete(task, todayKey)
      toast.success(
        task.status === 'completed'
          ? 'Task reopened'
          : task.is_recurring
            ? 'Task completed & next occurrence scheduled'
            : 'Task completed',
      )
      await loadData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update task')
    }
  }

  const handleDelete = async () => {
    if (!user || !deleting) return
    setDeleteLoading(true)
    try {
      const db = requireSupabase()
      const { error: err } = await db
        .from('tasks')
        .delete()
        .eq('id', deleting.id)
        .eq('user_id', user.id)
      if (err) throw new Error(err.message)
      toast.success('Task deleted')
      setDeleting(null)
      await loadData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete task')
    } finally {
      setDeleteLoading(false)
    }
  }

  const stats = useMemo(() => {
    const pending = tasks.filter((t) => t.status === 'pending')
    const completed = tasks.filter((t) => t.status === 'completed')
    const overdue = pending.filter((t) => isOverdueDate(t.due_date, todayKey))
    const todayCount = tasks.filter((t) => t.due_date === todayKey).length
    return {
      pending: pending.length,
      completed: completed.length,
      overdue: overdue.length,
      todayCount,
    }
  }, [tasks, todayKey])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return tasks.filter((t) => {
      if (filter === 'pending' && t.status !== 'pending') return false
      if (filter === 'completed' && t.status !== 'completed') return false
      if (filter === 'overdue' && !(t.status === 'pending' && isOverdueDate(t.due_date, todayKey))) {
        return false
      }
      if (q) {
        const hay = `${t.title} ${t.description ?? ''} ${t.category}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [tasks, filter, search, todayKey])

  const priorityTone: Record<Task['priority'], 'rose' | 'amber' | 'blue'> = {
    high: 'rose',
    medium: 'amber',
    low: 'blue',
  }

  if (loading) return <LoadingState label="Loading your planner..." />

  return (
    <div className="space-y-6">
      <PageHeader
        title="Daily Planner"
        subtitle="Manage priorities, recurring routines, and overdue tasks."
        action={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Add Task
          </Button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={loadData} />}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Today's Tasks" value={stats.todayCount} icon={Calendar} accent="sky" />
        <StatCard label="Pending" value={stats.pending} icon={CheckSquare} accent="blue" />
        <StatCard
          label="Overdue"
          value={stats.overdue}
          icon={AlertTriangle}
          accent={stats.overdue > 0 ? 'amber' : 'emerald'}
        />
        <StatCard label="Completed" value={stats.completed} icon={Check} accent="emerald" />
      </div>

      {/* Filters + Search */}
      <GlassCard padding="sm" className="flex flex-col md:flex-row gap-3 md:items-center justify-between">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['pending', 'Pending'],
              ['overdue', 'Overdue'],
              ['completed', 'Completed'],
              ['all', 'All'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer',
                filter === key
                  ? 'bg-blue-500/25 text-white border border-blue-400/35'
                  : 'text-slate-400 hover:text-white hover:bg-white/6 border border-transparent',
              )}
            >
              {label}
              {key === 'overdue' && stats.overdue > 0 && (
                <span className="ml-1.5 px-1.5 py-0.2 rounded-full bg-rose-500/30 text-rose-200 text-[10px]">
                  {stats.overdue}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tasks or category..."
            className="pl-9 h-9"
          />
        </div>
      </GlassCard>

      {/* Task List */}
      <GlassCard>
        {filtered.length === 0 ? (
          <EmptyState
            icon={CheckSquare}
            title={search ? 'No matching tasks' : `No ${filter === 'all' ? '' : filter} tasks`}
            description={
              search
                ? 'Try clearing your search or switching status filters.'
                : 'Create a task with priority, due date, and optional recurrence.'
            }
            action={
              !search && (
                <Button size="sm" variant="secondary" onClick={openCreate}>
                  <Plus className="h-3.5 w-3.5" />
                  Create task
                </Button>
              )
            }
          />
        ) : (
          <ul className="divide-y divide-white/6">
            {filtered.map((task) => {
              const overdue = task.status === 'pending' && isOverdueDate(task.due_date, todayKey)
              return (
                <li
                  key={task.id}
                  className={cn(
                    'flex flex-col sm:flex-row sm:items-center gap-3 py-3.5 px-2 rounded-xl transition-colors hover:bg-white/[0.02]',
                    overdue && 'bg-rose-500/[0.04]',
                  )}
                >
                  <div className="flex items-start gap-3 flex-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => handleToggle(task)}
                      aria-label={`Toggle ${task.title}`}
                      className={cn(
                        'mt-0.5 h-5 w-5 rounded-md border flex items-center justify-center shrink-0 cursor-pointer transition-colors',
                        task.status === 'completed'
                          ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                          : 'border-slate-500 hover:border-sky-400',
                      )}
                    >
                      {task.status === 'completed' && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p
                        className={cn(
                          'text-sm font-medium',
                          task.status === 'completed'
                            ? 'line-through text-slate-500'
                            : 'text-slate-100',
                        )}
                      >
                        {task.title}
                      </p>
                      {task.description && (
                        <p className="text-xs text-slate-400 mt-0.5 line-clamp-2">
                          {task.description}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-2 mt-2">
                        <Badge tone={priorityTone[task.priority]} className="capitalize">
                          {task.priority}
                        </Badge>
                        <Badge tone="neutral">{task.category}</Badge>
                        {task.due_date && (
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 text-[11px]',
                              overdue ? 'text-rose-400 font-medium' : 'text-slate-400',
                            )}
                          >
                            <Calendar className="h-3 w-3" />
                            {overdue ? 'Overdue • ' : ''}
                            {task.due_date === todayKey
                              ? 'Today'
                              : formatDateKey(task.due_date, 'd MMM yyyy')}
                          </span>
                        )}
                        {task.is_recurring && task.recurrence_rule !== 'none' && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-violet-300 capitalize">
                            <Repeat className="h-3 w-3" />
                            {task.recurrence_rule}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 self-end sm:self-center">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => openEdit(task)}
                      aria-label={`Edit ${task.title}`}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setDeleting(task)}
                      aria-label={`Delete ${task.title}`}
                      className="hover:text-rose-400 hover:bg-rose-500/10"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </GlassCard>

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Task' : 'Create Task'}
        description="Tasks sync directly to your Supabase database."
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <Field label="Title" htmlFor="task-title" error={errors.title?.message}>
            <Input id="task-title" placeholder="Finish DBMS revision notes" {...register('title')} />
          </Field>

          <Field label="Description" htmlFor="task-desc" error={errors.description?.message}>
            <Textarea id="task-desc" placeholder="Optional details or checklist..." {...register('description')} />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Due Date" htmlFor="task-due" error={errors.due_date?.message}>
              <Input id="task-due" type="date" {...register('due_date')} />
            </Field>
            <Field label="Priority" htmlFor="task-priority" error={errors.priority?.message}>
              <Select id="task-priority" {...register('priority')}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </Select>
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Category" htmlFor="task-cat" error={errors.category?.message}>
              <Select id="task-cat" {...register('category')}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Recurring" htmlFor="task-rec" error={errors.recurrence_rule?.message}>
              <Select id="task-rec" {...register('recurrence_rule')}>
                <option value="none">One-time</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </Select>
            </Field>
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={isSubmitting}>
              {editing ? 'Save Changes' : 'Create Task'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete task?"
        description={`This will permanently remove "${deleting?.title}" from your planner.`}
        loading={deleteLoading}
        onCancel={() => setDeleting(null)}
        onConfirm={handleDelete}
      />
    </div>
  )
}
