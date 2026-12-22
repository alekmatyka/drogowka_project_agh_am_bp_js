package DataModel;

import DataModel.trafficResolvers.DefinedDirectionPhaseData;
import DataModel.trafficResolvers.DefinedDirectionsTrafficResolver;
import DataModel.trafficResolvers.TrafficResolverType;
import Events.Event;
import org.locationtech.jts.geom.Coordinate;

import java.util.*;

public class StreetModel {

    private Set<JunctionNode> nodes = new HashSet<>();

    private Set<EntryNodeRecord> customEntryNodes = new HashSet<>();

    private Map<Coordinate, JunctionNode> junctionNodeMap = new HashMap<>();

    List<Event> events = new ArrayList<>();
    public StreetModel() {
    }

    public void addNode(JunctionNode node) {
        nodes.add(node);
    }

    public JunctionNode getOrCreateNode(Coordinate coordinate) {
        if (junctionNodeMap.containsKey(coordinate)) return junctionNodeMap.get(coordinate);
        else {
            JunctionNode node = new JunctionNode(coordinate);
            junctionNodeMap.put(coordinate,node);
            return node;
        }
    }

    public int getNodeCount(){
        return junctionNodeMap.size();
    }

    public List<JunctionNode> getNodes() {
        return junctionNodeMap.values().stream().toList();
    }

    public boolean doesNodeExistsAtCoordinate(Coordinate coord){
        return junctionNodeMap.containsKey(coord);
    }

    public Set<EntryNodeRecord> getCustomEntryNodes() {
        return customEntryNodes;
    }

    public void setCustomEntryNodes(Set<EntryNodeRecord> customEntryNodes) {
        this.customEntryNodes = customEntryNodes;
    }

    public void addCustomEntryNode(EntryNodeRecord entryNodeRecord){
        this.customEntryNodes.add(entryNodeRecord);
    }

    public void addEvent(Event event) {
        this.events.add(event);
    }

    public List<Event> getEvents() {
        return events;
    }

    public void applyPhases(Map<String, List<List<DefinedDirectionPhaseData>>> phasesMap, int index){
        for(JunctionNode node: this.getNodes()){
            if (node.getLightId() != null){
                if(node.getTrafficResolver().getType() == TrafficResolverType.LIGHTS_MULTI_DIRECTION){
                    DefinedDirectionsTrafficResolver resolver = (DefinedDirectionsTrafficResolver) node.getTrafficResolver();
                    if(phasesMap.containsKey(node.getLightId())){
                        resolver.setPhases(phasesMap.get(node.getLightId()).get(index));
                    }
                }
            }
        }
    }
}
