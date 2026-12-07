import { useNavigate } from 'react-router-dom';
import DockerRunConverter from '../components/DockerRunConverter';
import PageHeader from '../components/PageHeader';

export default function Convert() {
  const navigate = useNavigate();

  const handleUseAsStack = (compose: string) => {
    sessionStorage.setItem('dockwatch_prefill', compose);
    navigate('/new');
  };

  return (
    <div className="space-y-6 max-w-[1400px] mx-auto">
      <PageHeader
        eyebrow="Migration Helper"
        title="Docker Run Converter"
        description="Turn a docker run command into a compose file and save it as a new stack."
        actions={<button onClick={() => navigate('/')} className="btn-secondary">Back</button>}
      />

      <DockerRunConverter onUseCompose={handleUseAsStack} />
    </div>
  );
}
