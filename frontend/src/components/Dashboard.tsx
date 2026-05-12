import { useEffect, useState, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { LogOut, Settings, Activity, Flame, Search, RefreshCw, X, MapPin, Heart, TrendingUp, Info, Link } from 'lucide-react';

export default function Dashboard() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [user, setUser] = useState<any>(null);
  const [activities, setActivities] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  
  // Height/Weight/Age/Gender form state
  const [showSettings, setShowSettings] = useState(false);
  const [height, setHeight] = useState('');
  const [weight, setWeight] = useState('');
  const [age, setAge] = useState('');
  const [gender, setGender] = useState('Male');
  const [bmr, setBmr] = useState<number | null>(null);

  // Filtering & Sorting State
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [activityType, setActivityType] = useState('');
  const [sortBy, setSortBy] = useState('date-desc');
  
  // Pagination State
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalActivities, setTotalActivities] = useState(0);

  // Modal State
  const [selectedActivity, setSelectedActivity] = useState<any>(null);

  useEffect(() => {
    // Handle redirect params from Strava OAuth callback
    const stravaParam = searchParams.get('strava');
    const errorParam = searchParams.get('error');
    if (stravaParam === 'connected') {
      setSuccessMsg('Strava connected successfully! You can now sync your activities.');
      setSearchParams({}, { replace: true });
    } else if (errorParam === 'strava_already_linked') {
      setErrorMsg('This Strava account is already linked to a different user.');
      setSearchParams({}, { replace: true });
    } else if (errorParam) {
      setErrorMsg(`Connection error: ${errorParam.replace(/_/g, ' ')}`);
      setSearchParams({}, { replace: true });
    }
    fetchUser();
  }, []);

  const fetchUser = async () => {
    try {
      const res = await axios.get('/auth/me');
      setUser(res.data.user);
      setHeight(res.data.user.height?.toString() || '');
      setWeight(res.data.user.weight?.toString() || '');
      setAge(res.data.user.age?.toString() || '');
      setGender(res.data.user.gender || 'Male');
      
      if (res.data.user.weight) {
        fetchBmr();
        fetchActivities(1); // Fetch DB activities
      } else {
        setShowSettings(true);
        setLoading(false);
      }
    } catch (error) {
      console.error("Not logged in", error);
      navigate('/');
    }
  };

  const fetchBmr = async () => {
    try {
      const res = await axios.get('/api/user/bmr');
      setBmr(res.data.bmr);
    } catch (error) {
      console.error("Failed to fetch BMR", error);
    }
  };

  const fetchActivities = async (pageNum = 1) => {
    setLoading(true);
    setErrorMsg('');
    try {
      let url = `/api/activities?page=${pageNum}&limit=10`;
      if (startDate) url += `&startDate=${startDate}`;
      if (endDate) url += `&endDate=${endDate}`;
      if (activityType) url += `&type=${activityType}`;

      const res = await axios.get(url);
      setActivities(res.data.activities);
      setTotalPages(res.data.totalPages);
      setTotalActivities(res.data.totalActivities);
      setPage(res.data.currentPage);
    } catch (error: any) {
      console.error("Failed to fetch activities", error);
      setErrorMsg(error.response?.data?.error || 'Failed to fetch activities from DB.');
    } finally {
      setLoading(false);
    }
  };

  const handleSyncStrava = async () => {
    setSyncing(true);
    setErrorMsg('');
    try {
      const res = await axios.post('/api/activities/sync');
      alert(`Successfully synced ${res.data.count} activities from Strava!`);
      fetchActivities(1);
    } catch (error: any) {
      console.error("Sync failed", error);
      setErrorMsg(error.response?.data?.error || 'Failed to sync with Strava.');
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveMetrics = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await axios.post('/api/user/metrics', {
        height: parseFloat(height),
        weight: parseFloat(weight),
        age: parseInt(age, 10),
        gender
      });
      setShowSettings(false);
      fetchBmr();
      fetchActivities(1);
    } catch (error) {
      alert("Failed to save metrics");
    }
  };

  const handleLogout = async () => {
    try {
      await axios.post('/auth/logout');
      navigate('/');
    } catch (e) { }
  };

  const handlePageChange = (newPage: number) => {
    if (newPage >= 1 && newPage <= totalPages) {
      fetchActivities(newPage);
    }
  };

  const sortedActivities = useMemo(() => {
    return [...activities].sort((a, b) => {
      if (sortBy === 'date-desc') return new Date(b.startDate).getTime() - new Date(a.startDate).getTime();
      if (sortBy === 'date-asc') return new Date(a.startDate).getTime() - new Date(b.startDate).getTime();
      if (sortBy === 'cals-desc') return b.calculatedCalories - a.calculatedCalories;
      if (sortBy === 'cals-asc') return a.calculatedCalories - b.calculatedCalories;
      return 0;
    });
  }, [activities, sortBy]);

  const stravaConnected = !!user?.stravaId;

  if (!user && loading && activities.length === 0) return <div className="flex-center full-screen">Loading...</div>;

  return (
    <div className="container">
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Activity className="text-accent" />
          <h2>Strava <span className="gradient-text">Burn</span></h2>
        </div>
        <div style={{ display: 'flex', gap: '1rem' }}>
          {!showSettings && stravaConnected && (
             <button 
                onClick={handleSyncStrava} 
                disabled={syncing}
                className="btn-primary" 
                style={{ background: 'transparent', border: '1px solid var(--accent)', color: 'var(--accent)' }}>
                <RefreshCw size={18} className={syncing ? 'spin' : ''} />
                {syncing ? 'Syncing...' : 'Sync Strava'}
             </button>
          )}
          <button 
            onClick={() => setShowSettings(!showSettings)} 
            className="btn-primary" 
            style={{ background: 'transparent', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}>
            <Settings size={18} />
          </button>
          <button onClick={handleLogout} className="btn-primary" style={{ background: 'transparent', color: 'var(--text-secondary)' }}>
            <LogOut size={18} />
          </button>
        </div>
      </header>

      {successMsg && (
        <div className="glass-card" style={{ marginBottom: '2rem', border: '1px solid #4ade80', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <p style={{ color: '#4ade80', margin: 0 }}>{successMsg}</p>
          <button onClick={() => setSuccessMsg('')} style={{ background: 'none', border: 'none', color: '#4ade80', cursor: 'pointer', padding: '0 0.25rem' }}><X size={18} /></button>
        </div>
      )}

      {errorMsg && (
        <div className="glass-card" style={{ marginBottom: '2rem', border: '1px solid var(--accent)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <p style={{ color: 'var(--accent)', margin: 0 }}>{errorMsg}</p>
          <button onClick={() => setErrorMsg('')} style={{ background: 'none', border: 'none', color: 'var(--accent)', cursor: 'pointer', padding: '0 0.25rem' }}><X size={18} /></button>
        </div>
      )}

      {/* Strava connect prompt — shown when user hasn't linked Strava yet */}
      {!stravaConnected && (
        <div className="glass-card" style={{ marginBottom: '2rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', border: '1px solid rgba(255,69,0,0.3)', background: 'rgba(255,69,0,0.04)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <Link size={28} className="text-accent" style={{ flexShrink: 0 }} />
            <div>
              <div style={{ fontWeight: 600, marginBottom: '0.25rem' }}>Connect your Strava account</div>
              <div className="text-muted" style={{ fontSize: '0.875rem' }}>Link Strava to sync activities and calculate calories burned.</div>
            </div>
          </div>
          <a
            href="http://localhost:3000/auth/strava"
            className="btn-primary"
            style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}
          >
            <Activity size={18} /> Connect Strava
          </a>
        </div>
      )}

      {showSettings && (
        <div className="glass-card" style={{ marginBottom: '2rem' }}>
          <h3 style={{ marginBottom: '1.5rem' }}>Your Body Metrics</h3>
          <p className="text-muted" style={{ marginBottom: '1.5rem' }}>We need this to accurately calculate your calories burned and BMR.</p>
          <form onSubmit={handleSaveMetrics} style={{ display: 'flex', gap: '1rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div className="input-group" style={{ marginBottom: 0, flex: '1 1 120px' }}>
              <label>Height (cm)</label>
              <input type="number" required value={height} onChange={e => setHeight(e.target.value)} placeholder="180" />
            </div>
            <div className="input-group" style={{ marginBottom: 0, flex: '1 1 120px' }}>
              <label>Weight (kg)</label>
              <input type="number" step="0.1" required value={weight} onChange={e => setWeight(e.target.value)} placeholder="75" />
            </div>
            <div className="input-group" style={{ marginBottom: 0, flex: '1 1 120px' }}>
              <label>Age</label>
              <input type="number" required value={age} onChange={e => setAge(e.target.value)} placeholder="25" />
            </div>
            <div className="input-group" style={{ marginBottom: 0, flex: '1 1 120px' }}>
              <label>Gender</label>
              <select value={gender} onChange={e => setGender(e.target.value)} style={{ padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--bg-primary)', color: 'var(--text-primary)' }}>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
              </select>
            </div>
            <button type="submit" className="btn-primary" style={{ flex: '1 1 100%' }}>Save Metrics</button>
          </form>
        </div>
      )}

      {!showSettings && bmr && (
        <div className="glass-card" style={{ marginBottom: '2rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <Info className="text-accent" />
          <div>
            <div style={{ fontWeight: 'bold' }}>Basal Metabolic Rate (BMR): <span className="text-accent">{bmr} kcal/day</span></div>
            <div className="text-muted" style={{ fontSize: '0.85rem' }}>This is how many calories your body burns at rest.</div>
          </div>
        </div>
      )}

      {!showSettings && (
        <div className="glass-card" style={{ marginBottom: '2rem', padding: '1.5rem' }}>
          <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div className="input-group" style={{ marginBottom: 0, flex: 1, minWidth: '120px' }}>
              <label>Start Date</label>
              <input 
                type="date" 
                value={startDate} 
                onChange={e => setStartDate(e.target.value)} 
                onClick={(e) => { try { e.currentTarget.showPicker(); } catch(err){} }}
                style={{ cursor: 'pointer' }}
              />
            </div>
            <div className="input-group" style={{ marginBottom: 0, flex: 1, minWidth: '120px' }}>
              <label>End Date</label>
              <input 
                type="date" 
                value={endDate} 
                onChange={e => setEndDate(e.target.value)} 
                onClick={(e) => { try { e.currentTarget.showPicker(); } catch(err){} }}
                style={{ cursor: 'pointer' }}
              />
            </div>
            <div className="input-group" style={{ marginBottom: 0, flex: 1, minWidth: '120px' }}>
              <label>Type</label>
              <select 
                value={activityType} 
                onChange={e => setActivityType(e.target.value)}
                style={{ padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--bg-primary)', color: 'var(--text-primary)' }}>
                <option value="">All</option>
                <option value="Run">Run</option>
                <option value="Ride">Ride</option>
                <option value="Swim">Swim</option>
                <option value="Walk">Walk</option>
                <option value="Workout">Workout</option>
              </select>
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: '1rem' }}>
              <button onClick={() => fetchActivities(1)} className="btn-primary">
                <Search size={18} />
                Filter
              </button>
            </div>
            
            <div className="input-group" style={{ marginBottom: 0, marginLeft: 'auto', minWidth: '200px' }}>
              <label>Sort Page By</label>
              <select 
                value={sortBy} 
                onChange={e => setSortBy(e.target.value)}
                style={{ padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--bg-primary)', color: 'var(--text-primary)' }}>
                <option value="date-desc">Date (Recent to Oldest)</option>
                <option value="date-asc">Date (Oldest to Recent)</option>
                <option value="cals-desc">Calories (Max to Min)</option>
                <option value="cals-asc">Calories (Min to Max)</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {!showSettings && loading && activities.length === 0 && (
        <div className="glass-card flex-center" style={{ padding: '4rem' }}>
          <div className="text-muted">Fetching your workouts...</div>
        </div>
      )}

      {!showSettings && !loading && sortedActivities.length === 0 && !errorMsg && (
        <div className="glass-card flex-center" style={{ padding: '4rem', textAlign: 'center', flexDirection: 'column', gap: '1rem' }}>
          <Activity size={48} className="text-muted" />
          <h3 className="text-muted">No activities found</h3>
          <p className="text-muted">Try syncing with Strava or adjusting your filters!</p>
        </div>
      )}

      {!showSettings && sortedActivities.length > 0 && (
        <>
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            {sortedActivities.map(act => {
              const diff = act.stravaCalories ? act.calculatedCalories - act.stravaCalories : 0;
              const diffPercent = act.stravaCalories ? Math.round((diff / act.stravaCalories) * 100) : 0;
              return (
                <div 
                  key={act.id} 
                  className="glass-card activity-card" 
                  onClick={() => setSelectedActivity(act)}
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1rem 1.5rem', cursor: 'pointer', transition: 'all 0.2s' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                    <h3 style={{ margin: 0, fontSize: '1.1rem' }}>{act.name}</h3>
                    <div style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
                      {new Date(act.startDate).toLocaleDateString()} • {act.type} • {(act.distance / 1000).toFixed(2)} km
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.25rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--accent)', fontSize: '1.25rem', fontWeight: 700 }}>
                      <Flame size={20} />
                      {act.calculatedCalories} kcal
                    </div>
                    {act.stravaCalories && diffPercent !== 0 && (
                      <div style={{ fontSize: '0.75rem', color: diff > 0 ? '#4ade80' : '#f87171' }}>
                        {diff > 0 ? '+' : ''}{diffPercent}% vs Strava
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '1rem', marginTop: '2rem' }}>
            <button 
              onClick={() => handlePageChange(page - 1)} 
              disabled={page === 1}
              className="btn-primary" 
              style={{ padding: '0.5rem 1rem', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', color: page === 1 ? 'var(--text-muted)' : 'var(--text-primary)' }}>
              Previous
            </button>
            <span className="text-muted">Page {page} of {totalPages} ({totalActivities} total)</span>
            <button 
              onClick={() => handlePageChange(page + 1)} 
              disabled={page === totalPages}
              className="btn-primary" 
              style={{ padding: '0.5rem 1rem', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', color: page === totalPages ? 'var(--text-muted)' : 'var(--text-primary)' }}>
              Next
            </button>
          </div>
        </>
      )}

      {selectedActivity && (
        <div className="modal-backdrop" onClick={() => setSelectedActivity(null)} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000, padding: '1rem' }}>
          <div className="glass-card" onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: '600px', maxHeight: '90vh', overflowY: 'auto', position: 'relative' }}>
            <button onClick={() => setSelectedActivity(null)} style={{ position: 'absolute', top: '1rem', right: '1rem', background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}>
              <X size={24} />
            </button>
            
            <h2 style={{ marginBottom: '0.5rem', paddingRight: '2rem' }}>{selectedActivity.name}</h2>
            <div className="text-accent" style={{ marginBottom: '1.5rem', display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
              {new Date(selectedActivity.startDate).toLocaleString()} • {selectedActivity.type}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '1rem', marginBottom: '2rem' }}>
              <div className="glass-card" style={{ padding: '1rem', background: 'rgba(255,255,255,0.02)' }}>
                <div className="text-muted" style={{ fontSize: '0.85rem', marginBottom: '0.25rem' }}><MapPin size={14} style={{ display: 'inline', marginRight: '0.25rem' }} />Distance</div>
                <div style={{ fontSize: '1.25rem', fontWeight: 600 }}>{(selectedActivity.distance / 1000).toFixed(2)} km</div>
              </div>
              <div className="glass-card" style={{ padding: '1rem', background: 'rgba(255,255,255,0.02)' }}>
                <div className="text-muted" style={{ fontSize: '0.85rem', marginBottom: '0.25rem' }}><Activity size={14} style={{ display: 'inline', marginRight: '0.25rem' }} />Moving Time</div>
                <div style={{ fontSize: '1.25rem', fontWeight: 600 }}>{Math.floor(selectedActivity.movingTime / 60)} min</div>
              </div>
              <div className="glass-card" style={{ padding: '1rem', background: 'rgba(255,255,255,0.02)' }}>
                <div className="text-muted" style={{ fontSize: '0.85rem', marginBottom: '0.25rem' }}><TrendingUp size={14} style={{ display: 'inline', marginRight: '0.25rem' }} />Elevation</div>
                <div style={{ fontSize: '1.25rem', fontWeight: 600 }}>{selectedActivity.elevationGain || 0} m</div>
              </div>
              {selectedActivity.averageHeartrate && (
                <div className="glass-card" style={{ padding: '1rem', background: 'rgba(255,255,255,0.02)' }}>
                  <div className="text-muted" style={{ fontSize: '0.85rem', marginBottom: '0.25rem' }}><Heart size={14} style={{ display: 'inline', marginRight: '0.25rem' }} />Avg HR</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 600 }}>{selectedActivity.averageHeartrate} bpm</div>
                </div>
              )}
            </div>

            <div style={{ background: 'rgba(255, 69, 0, 0.05)', border: '1px solid rgba(255, 69, 0, 0.2)', padding: '1.5rem', borderRadius: '12px', marginBottom: '1.5rem' }}>
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
                <Flame className="text-accent" /> Calories Comparison
              </h3>
              
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                <span className="text-muted">Strava Estimate:</span>
                <span style={{ fontWeight: 600 }}>{selectedActivity.stravaCalories || 'N/A'} kcal</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '1rem' }}>
                <span className="text-accent" style={{ fontWeight: 600 }}>Our MET Calculation:</span>
                <span className="text-accent" style={{ fontWeight: 700 }}>{selectedActivity.calculatedCalories} kcal</span>
              </div>

              <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '1rem' }}>
                <div className="text-muted" style={{ fontSize: '0.85rem', marginBottom: '0.5rem' }}>Calculation Details:</div>
                <code style={{ background: 'rgba(0,0,0,0.2)', padding: '0.5rem', borderRadius: '6px', display: 'block', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                  MET Value ({selectedActivity.type}): {selectedActivity.metValueUsed || 5.0} <br/>
                  Formula: MET x Weight(kg) x Time(hrs)
                </code>
              </div>
            </div>

            {selectedActivity.mapPolyline && (
              <div className="text-muted" style={{ fontSize: '0.85rem', textAlign: 'center' }}>
                Map data is available for this route.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
