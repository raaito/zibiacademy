import { supabase } from '../supabaseClient';

/**
 * Completely deletes a user from storage, public tables, and auth.users
 * via the `delete_user_completely` SECURITY DEFINER RPC.
 * Falls back to deleting from `profiles` if the RPC has not yet been created.
 */
export const deleteUserCompletely = async (userId, avatarUrl = null) => {
  // 1. Clean up storage assets (best-effort)
  try {
    if (avatarUrl && avatarUrl.includes('/storage/v1/object/public/avatars/')) {
      const avatarPath = decodeURIComponent(
        avatarUrl.split('/storage/v1/object/public/avatars/')[1].split('?')[0]
      );
      if (avatarPath) {
        await supabase.storage.from('avatars').remove([avatarPath]);
      }
    }

    const [{ data: snaps }, { data: infractions }] = await Promise.all([
      supabase.from('proctoring_snapshots').select('evidence_path').eq('candidate_id', userId),
      supabase.from('infraction_logs').select('evidence_path').eq('candidate_id', userId)
    ]);

    const evidencePaths = [
      ...(snaps || []).map(s => s.evidence_path),
      ...(infractions || []).map(i => i.evidence_path)
    ].filter(Boolean);

    if (evidencePaths.length > 0) {
      await supabase.storage.from('proctoring-evidence').remove([...new Set(evidencePaths)]);
    }
  } catch (err) {
    console.warn('Storage cleanup notice during user deletion:', err);
  }

  // 2. Call SECURITY DEFINER RPC to delete from auth.users + all cascading tables
  const { error: rpcError } = await supabase.rpc('delete_user_completely', {
    target_user_id: userId
  });

  if (!rpcError) {
    return { error: null, wipedAuth: true };
  }

  // Fallback only if RPC function hasn't been installed yet in Supabase
  const isMissingRpc =
    rpcError.code === 'PGRST202' ||
    rpcError.code === '42883' ||
    /could not find the function/i.test(rpcError.message || '');

  if (isMissingRpc) {
    const { error: fallbackError } = await supabase.from('profiles').delete().eq('id', userId);
    return { error: fallbackError, wipedAuth: false };
  }

  return { error: rpcError, wipedAuth: false };
};
