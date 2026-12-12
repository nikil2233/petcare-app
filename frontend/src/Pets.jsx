import { useEffect, useState } from 'react';
import { supabase } from './lib/supabase';

const SPECIES = ['Dog', 'Cat', 'Bird', 'Rabbit', 'Other'];
const GENDERS = [
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
  { value: 'unknown', label: 'Not sure' },
];
const emptyForm = { name: '', species: 'Dog', breed: '', age: '', gender: 'unknown' };

export default function Pets({ user }) {
  const [pets, setPets] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function loadPets() {
    const { data, error: loadError } = await supabase
      .from('pets')
      .select('id, name, species, breed, age, gender')
      .is('deleted_at', null)
      .order('created_at', { ascending: false });
    if (loadError) setError(loadError.message);
    else setPets(data);
    setLoaded(true);
  }

  useEffect(() => {
    loadPets();
  }, []);

  function change(field) {
    return (e) => setForm({ ...form, [field]: e.target.value });
  }

  async function addPet(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    const { error: addError } = await supabase.from('pets').insert({
      owner_id: user.id,
      name: form.name.trim(),
      species: form.species,
      breed: form.breed.trim() || null,
      age: form.age === '' ? null : Number(form.age),
      gender: form.gender,
    });
    if (addError) {
      setError(addError.message);
    } else {
      setForm(emptyForm);
      setShowForm(false);
      loadPets();
    }
    setSaving(false);
  }

  async function removePet(pet) {
    if (!window.confirm(`Remove ${pet.name} from your pets?`)) return;
    setError('');
    const { error: removeError } = await supabase
      .from('pets')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', pet.id);
    if (removeError) setError(removeError.message);
    else loadPets();
  }

  function describe(pet) {
    const parts = [pet.species];
    if (pet.breed) parts.push(pet.breed);
    if (pet.age != null) parts.push(pet.age === 1 ? '1 year' : `${pet.age} years`);
    return parts.join(', ');
  }

  return (
    <section>
      <div className="section-head">
        <h2>
          My pets
          {loaded && <span className="count">{pets.length}</span>}
        </h2>
        {!showForm && pets.length > 0 && (
          <button type="button" className="small" onClick={() => setShowForm(true)}>
            Add a pet
          </button>
        )}
      </div>

      {error && <p className="error">{error}</p>}

      {showForm && (
        <div className="panel">
          <form onSubmit={addPet}>
            <h3>Add a pet</h3>
            <div>
              <label className="field-label" htmlFor="pet-name">Name</label>
              <input id="pet-name" value={form.name} onChange={change('name')} required />
            </div>
            <div>
              <span className="field-label">Species</span>
              <div className="chips" role="group" aria-label="Species">
                {SPECIES.map((s) => (
                  <button type="button" key={s} className="chip" aria-pressed={form.species === s}
                    onClick={() => setForm({ ...form, species: s })}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
            <div className="form-row">
              <div>
                <label className="field-label" htmlFor="pet-breed">Breed (optional)</label>
                <input id="pet-breed" value={form.breed} onChange={change('breed')} />
              </div>
              <div>
                <label className="field-label" htmlFor="pet-age">Age in years (optional)</label>
                <input id="pet-age" type="number" min="0" value={form.age} onChange={change('age')} />
              </div>
            </div>
            <div>
              <span className="field-label">Gender</span>
              <div className="chips" role="group" aria-label="Gender">
                {GENDERS.map((g) => (
                  <button type="button" key={g.value} className="chip" aria-pressed={form.gender === g.value}
                    onClick={() => setForm({ ...form, gender: g.value })}>
                    {g.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="form-actions">
              <button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save pet'}</button>
              <button type="button" className="secondary" onClick={() => { setShowForm(false); setForm(emptyForm); }}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {loaded && pets.length === 0 && !showForm && (
        <div className="empty">
          <p>You haven't added a pet yet. Add one to book vets and boarding faster.</p>
          <button type="button" onClick={() => setShowForm(true)}>Add your first pet</button>
        </div>
      )}

      <div className="pet-grid">
        {pets.map((pet) => (
          <div className="pet-card" key={pet.id}>
            <div className="pet-avatar" aria-hidden="true">{pet.name.trim()[0]?.toUpperCase()}</div>
            <div className="pet-info">
              <p className="pet-name">{pet.name}</p>
              <p className="pet-meta">{describe(pet)}</p>
            </div>
            <button type="button" className="pet-remove" onClick={() => removePet(pet)}>
              Remove
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
