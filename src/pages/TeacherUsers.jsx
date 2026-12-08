import AccessUsersPanel from '../components/AccessUsersPanel';

export default function TeacherUsers() {
  return (
    <AccessUsersPanel
      tone="paper"
      title="Giriş hüquqları"
      description="Tələbənin girişini bağlaya və ya aça bilərsiniz. Siyahıda qrup nömrəsi görünür. Silmə yumşaqdır, sonra bərpa etmək olar."
      roles={[{ id: 'Student', label: 'Tələbələr' }]}
    />
  );
}
