import { useEffect, useState } from 'react';
import { supabase } from './lib/supabase';

const emptyForm = { name: '', species: 'Dog', breed: '', age: '', gender: 'unknown' };

export default function Pets({ user }) {
  const [pets, setPets] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');

  async function loadPets() {
    const { data, error: loadError } = await supabase
      .from('pets')
      .select('id, name, species, breed, age, gender')
      .is('deleted_at', null)
      .order('created_at', { ascending: false });
    if (loadError) setError(loadError.message);
    else setPets(data);
  }

  useEffect(() => {
    loadPets();
  }, []);

  function change(field) {
    return (e) => setForm({ ...form, [field]: e.target.value });
  }

  async function addPet(event) {
    event.preventDefault();
    setError('');
    const { error: addError } = await supabase.from('pets').insert({
      owner_id: user.id,
      name: form.name.trim(),
      species: form.species.trim(),
      breed: form.breed.trim() || null,
      age: form.age === '' ? null : Number(form.age),
      gender: form.gender,
    });
    if (addError) {
      setError(addError.message);
    } else {
      setForm(emptyForm);
      loadPets();
    }
  }

  async function removePet(id) {
    setError('');
    const { error: removeError } = await supabase
      .from('pets')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id);
    if (removeError) setError(removeError.message);
    else loadPets();
  }

  return (
    <section>
      <h2>My pets</h2>
      {pets.length === 0 && <p>No pets yet. Add your first one below.</p>}
      {pets.map((pet) => (
        <div className="card" key={pet.id}>
          <span>
            <strong>{pet.name}</strong> ({pet.species}
            {pet.breed ? `, ${pet.breed}` : ''}
            {pet.age != null ? `, ${pet.age} yrs` : ''})
          </span>
          <button type="button" className="link" onClick={() => removePet(pet.id)}>
            Remove
          </button>
        </div>
      ))}

      <form onSubmit={addPet}>
        <h3>Add a pet</h3>
        <input placeholder="Name" value={form.name} onChange={change('name')} required />
        <input placeholder="Species (Dog, Cat...)" value={form.species} onChange={change('species')} required />
        <input placeholder="Breed (optional)" value={form.breed} onChange={change('breed')} />
        <input type="number" min="0" placeholder="Age (optional)" value={form.age} onChange={change('age')} />
        <select value={form.gender} onChange={change('gender')}>
          <option value="unknown">Gender unknown</option>
          <option value="male">Male</option>
          <option value="female">Female</option>
        </select>
        <button type="submit">Add pet</button>
      </form>
      {error && <p className="error">{error}</p>}
    </section>
  );
}