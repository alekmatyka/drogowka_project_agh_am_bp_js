package SimulationBackend;

import DataModel.EntryNodeRecord;
import DataModel.JunctionNode;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;

public class TemporaryEntryNodeCalculation {
    private static final Set<String> major = Set.of("motorway", "trunk", "primary","service");


    public static List<JunctionNode> CalculateEntryNodes(List<JunctionNode> Nodes){
        List <JunctionNode> EntryNodes = new ArrayList<>();
        for(JunctionNode node: Nodes){
            if(node.hasLights()) continue;
            Set<JunctionNode> inNodes = node.getIngoingNodes();
            Set<JunctionNode> outNodes = node.getOutgoingNodes();
            if (inNodes.size() > 1 || outNodes.size() > 1) continue; // By się nie respiły na skrzyżowaniach
            if(!inNodes.isEmpty()) {
                boolean block = false;
                for (JunctionNode inNode : inNodes) {
                    String kind = node.getStreetsMap().get(inNode).getStreetProperties().getHighway();
                    if (major.contains(kind)) {
                        block = true;
                        break;
                    }
                }
                if (block) continue;
            }
            node.setInPriority(1);
            node.setOutPriority(1);
            EntryNodes.add(node);
        }
        return EntryNodes;
    }

    public static List<JunctionNode> CalculateCustom(Set<EntryNodeRecord> records){
        List<JunctionNode> EntryNodes = new ArrayList<>();
        for (EntryNodeRecord record: records){
            JunctionNode node = record.node();
            node.setInPriority(record.DestinationPriority());
            node.setOutPriority(record.SourcePriority());
            EntryNodes.add(node);
        }
        return EntryNodes;
    }
}
