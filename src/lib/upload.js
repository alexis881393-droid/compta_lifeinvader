import { supabase } from './supabase'

export const isImage = (f) => f.type?.startsWith('image/')

export async function uploadFile(file) {
  const safe = (file.name || 'image.png').normalize('NFD').replace(/[^\w.-]+/g, '_')
  const path = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${safe}`
  const { error } = await supabase.storage.from('media').upload(path, file, { contentType: file.type || undefined })
  if (error) throw error
  return supabase.storage.from('media').getPublicUrl(path).data.publicUrl
}
